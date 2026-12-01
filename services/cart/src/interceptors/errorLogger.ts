import { Code, ConnectError, type Interceptor } from '@connectrpc/connect';
import { kLoggerContext } from '../logger.js';

export const errorLoggingInterceptor: Interceptor = (next) => async (req) => {
	try {
		return await next(req);
	} catch (err) {
		const logger = req.contextValues.get(kLoggerContext);

		if (err instanceof ConnectError) {
			switch (err.code) {
				case Code.InvalidArgument:
				case Code.NotFound:
				case Code.Unauthenticated:
				case Code.PermissionDenied:
				case Code.AlreadyExists:
				case Code.FailedPrecondition:
				case Code.Aborted:
					logger.debug({ err }, `Error handling ${req.method.name}`);
					break;

				case Code.Internal:
				case Code.Unavailable:
				case Code.DeadlineExceeded:
				case Code.Unknown:
				case Code.Unimplemented:
				case Code.DataLoss:
				case Code.ResourceExhausted:
					logger.error({ err }, `Error handling ${req.method.name}`);
					break;

				default:
					logger.error({ err }, `Error handling ${req.method.name}`);
			}
		} else {
			logger.error({ err }, `Error handling ${req.method.name}`);
		}

		throw err;
	}
};
