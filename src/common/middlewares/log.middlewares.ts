import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { getRequestLogId } from '@/common/context/request-log.context';
import type { RequestWithRequestId } from '@/common/middlewares/correlation-id.middleware';
import { REQUEST_ID_HEADER } from '@/common/middlewares/request-id.constants';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private logger = new Logger('HTTP');
  use(req: Request, res: Response, next: NextFunction) {
    const requestId =
      getRequestLogId() ?? (req as RequestWithRequestId).requestId ?? req.get(REQUEST_ID_HEADER) ?? undefined;
    const idPrefix = requestId ? `[${requestId}] ` : '';
    this.logger.verbose(`${idPrefix}--------------------------------------------------------------------`);
    const { method, headers } = req;
    const originalUrl = req.originalUrl.replace(/\?.*$/, '');
    const ip = headers['x-forwarded-for'] ?? req.ip;
    const host = headers.host;
    const begin = Date.now();

    this.logger.verbose(`${idPrefix}[${method}] - ${host} - ${originalUrl} - ${ip}`);

    // Log the response information
    res.on('finish', () => {
      const end = Date.now();
      let timeSpent = end - begin;
      let unitTime = 'ms';
      if (timeSpent >= 1000) {
        timeSpent = timeSpent / 1000;
        unitTime = 's';
      }
      const { statusCode, statusMessage } = res;
      const logMessage = `${idPrefix}[${statusCode}] - ${statusMessage} - ${timeSpent}${unitTime}`;
      if (statusCode >= 500) {
        this.logger.error(logMessage);
      } else if (statusCode >= 400) {
        this.logger.warn(logMessage);
      } else {
        this.logger.verbose(logMessage);
      }
    });

    next();
  }
}
