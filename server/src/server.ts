import { app } from './app';
import { env } from './config/env';

const startServer = (): void => {
  app.listen(env.PORT, () => {
    console.log(`BillMate server listening on http://localhost:${env.PORT}`);
    if (!env.MONGODB_URI) {
      console.log(
        'MONGODB_URI is not configured yet. Set it in server/.env before connecting to MongoDB Atlas.',
      );
    }
  });
};

startServer();
