import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { AppError, type ErrorCode } from './app-error.js';

const STATUS_CODES: Partial<Record<number, ErrorCode>> = {
  400: 'VALIDATION_FAILED',
  401: 'NOT_SIGNED_IN',
  403: 'NOT_FOUND',
  404: 'NOT_FOUND',
  429: 'TOO_MANY_REQUESTS',
};

/** Turns every error into { code, message, fields, requestId }. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = (req.headers['x-request-id'] as string | undefined)?.slice(0, 64) ?? randomUUID();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Something went wrong';
    let fields: Record<string, string[]> = {};

    if (exception instanceof AppError) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      fields = exception.fields;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_CODES[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_FAILED');
      // Ownership rule: a forbidden record looks like a missing one.
      if (status === HttpStatus.FORBIDDEN) status = HttpStatus.NOT_FOUND;
      const body = exception.getResponse();
      if (status === HttpStatus.BAD_REQUEST && typeof body === 'object' && body && 'message' in body) {
        fields = groupValidationMessages((body as { message: unknown }).message);
        message = 'Some fields need attention';
      } else {
        message = exception.message;
      }
    } else {
      // Log the stack, but never the request body (it may hold a password).
      this.logger.error(`${req.method} ${req.path} failed (${requestId})`, (exception as Error)?.stack);
    }

    res.setHeader('x-request-id', requestId);
    res.status(status).json({ code, message, fields, requestId });
  }
}

function groupValidationMessages(raw: unknown): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const line of Array.isArray(raw) ? raw : [raw]) {
    if (typeof line !== 'string') continue;
    // class-validator messages start with the property name.
    const field = line.split(' ')[0] || '_';
    (fields[field] ??= []).push(line);
  }
  return fields;
}
