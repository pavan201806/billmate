import { env } from './env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  sendMail(message: MailMessage): Promise<void>;
}

/**
 * Development-only console mailer adapter.
 * Prints outgoing mail metadata and body to stdout for local verification.
 * Never use in production because reset links contain single-use tokens.
 */
export class ConsoleMailerAdapter implements Mailer {
  constructor(private readonly nodeEnv: string = env.NODE_ENV) {}

  async sendMail(message: MailMessage): Promise<void> {
    if (this.nodeEnv === 'production') {
      throw new Error(
        'ConsoleMailerAdapter cannot be used in production. Configure a real email provider.',
      );
    }

    console.info('[Mailer:Console] Outgoing message');
    console.info(`  To:      ${message.to}`);
    console.info(`  Subject: ${message.subject}`);
    console.info(`  Body:\n${message.text}`);
  }
}

export interface ResendMailerOptions {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const RESEND_EMAILS_ENDPOINT = 'https://api.resend.com/emails';

/**
 * Production transactional email adapter powered by Resend REST API (Node 20+ native fetch).
 * Never logs API keys, passwords, or password-reset token URLs.
 */
export class ResendMailerAdapter implements Mailer {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: ResendMailerOptions) {
    if (!options.apiKey || !options.apiKey.trim()) {
      throw new Error('RESEND_API_KEY is required to initialize ResendMailerAdapter.');
    }
    if (!options.from || !options.from.trim()) {
      throw new Error('MAIL_FROM is required to initialize ResendMailerAdapter.');
    }
    this.apiKey = options.apiKey.trim();
    this.from = options.from.trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  async sendMail(message: MailMessage): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchImpl(RESEND_EMAILS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new Error('Email provider request failed due to a network or timeout error.');
    }

    if (!response.ok) {
      throw new Error(`Email provider rejected delivery (HTTP ${response.status}).`);
    }
  }
}

export interface CreateMailerConfig {
  nodeEnv?: string;
  provider?: 'console' | 'resend';
  resendApiKey?: string;
  mailFrom?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Selects the appropriate Mailer implementation based on environment configuration.
 * - `resend`: uses ResendMailerAdapter when RESEND_API_KEY & MAIL_FROM are provided.
 * - `development`/`test`: defaults to ConsoleMailerAdapter.
 * - `production`: refuses ConsoleMailerAdapter and fails closed until Resend is configured.
 */
export const createMailer = (config: CreateMailerConfig = {}): Mailer => {
  const nodeEnv = config.nodeEnv ?? env.NODE_ENV;
  const provider =
    config.provider ??
    env.MAIL_PROVIDER ??
    (config.resendApiKey && config.mailFrom
      ? 'resend'
      : nodeEnv === 'production'
        ? 'resend'
        : 'console');

  if (provider === 'resend') {
    const apiKey = config.resendApiKey ?? env.RESEND_API_KEY;
    const from = config.mailFrom ?? env.MAIL_FROM;
    if (apiKey && from) {
      return new ResendMailerAdapter({ apiKey, from, fetchImpl: config.fetchImpl });
    }
    return {
      async sendMail(): Promise<void> {
        throw new Error(
          'Production email delivery is not configured. Set RESEND_API_KEY and MAIL_FROM.',
        );
      },
    };
  }

  return new ConsoleMailerAdapter(nodeEnv);
};

export const mailer: Mailer = createMailer();
