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
  async sendMail(message: MailMessage): Promise<void> {
    if (env.NODE_ENV === 'production') {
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

export const mailer: Mailer = new ConsoleMailerAdapter();
