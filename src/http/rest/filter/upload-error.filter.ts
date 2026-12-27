import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { INVALID_FILE_TYPE_MESSAGE } from '@src/http/rest/upload/audio-upload.options.js';
import type { Response } from 'express';

/**
 * `uploadToDisk()` refuses bytes of a type it does not allow with a 415, before storing them.
 * The API answers that with the same 400 as a file sent in the wrong field.
 */
@Catch(UnsupportedMediaTypeException)
export class UploadErrorFilter implements ExceptionFilter {
  catch(_exception: UnsupportedMediaTypeException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.BAD_REQUEST)
      .json({
        message: INVALID_FILE_TYPE_MESSAGE,
        error: 'Bad Request',
        statusCode: HttpStatus.BAD_REQUEST,
      });
  }
}
