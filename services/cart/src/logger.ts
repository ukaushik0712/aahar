import { createLogger } from '@aahar/logger';
import { createContextKey } from '@connectrpc/connect';

export const logger = createLogger({ name: '@aahar/cart' });
export const kLoggerContext = createContextKey<typeof logger>(logger);
