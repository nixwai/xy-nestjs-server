import type { ArgumentsHost } from '@nestjs/common';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  UnauthorizedException
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { HttpCode } from '#/common/enums/index.js';
import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { GlobalExceptionFilter } from '#/common/filters/global-exception.filter.js';
import type { ApiErrorResponse } from '#/common/types/index.js';
import { ImageBatchUploadException } from '#/modules/upload/errors/image-batch-upload.exception.js';
/** 异常过滤器测试使用的 HTTP 响应替身。 */
interface ResponseMock {
  /** 模拟设置 HTTP 状态码的方法。 */
  status: ReturnType<typeof vi.fn>;
  /** 模拟写入 JSON 响应的方法。 */
  json: ReturnType<typeof vi.fn>;
}

/** 创建异常过滤器测试使用的执行上下文。 */
function createHost(
  request: Partial<{
    /** 请求方法。 */
    method: string;
    /** 请求路径。 */
    path: string;
    /** 原始请求地址。 */
    originalUrl: string;
  }> = {}
): {
  /** 请求上下文。 */
  host: ArgumentsHost;
  /** HTTP 响应对象。 */
  response: ResponseMock;
} {
  const response: ResponseMock = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn()
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'GET',
        path: '/api/admin',
        originalUrl: '/api/admin',
        ...request
      }),
      getResponse: () => response
    })
  } as unknown as ArgumentsHost;

  return { host, response };
}

/** 读取响应写入的统一错误负载。 */
function readPayload(response: ResponseMock): ApiErrorResponse {
  return response.json.mock.calls[0]?.[0] as ApiErrorResponse;
}

/** 构造带指定驱动错误的数据库查询异常。 */
function createQueryFailedError(
  driverError: Error & {
    /** 数据库驱动错误编码。 */
    code?: string;
    /** 数据库错误编号。 */
    errno?: number;
    /** 数据库错误消息。 */
    sqlMessage?: string;
  }
): QueryFailedError {
  return new QueryFailedError('INSERT INTO secret_table', [], driverError);
}

describe('GlobalExceptionFilter', () => {
  it('应保留通用批量图片上传异常的脱敏明细', () => {
    const { host, response } = createHost();
    const exception = new ImageBatchUploadException({
      success: [],
      failed: [{ filename: 'C:\\tmp\\photo.png', reason: 'database secret' }],
      totalCount: 1,
      successCount: 0
    });

    new GlobalExceptionFilter().catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '所有图片上传失败',
      data: {
        success: [],
        failed: [{ filename: 'photo.png', reason: '图片上传失败' }],
        totalCount: 1,
        successCount: 0
      }
    });
  });

  it('应将客户端 HttpException 转换为 HTTP 200 业务错误响应', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new BadRequestException('请求参数错误'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '请求参数错误',
      data: null
    });
  });

  it('应合并参数校验异常中的多条消息', () => {
    const { host, response } = createHost();
    const exception = new BadRequestException({
      message: ['用户名不能为空', '密码长度不足']
    });

    new GlobalExceptionFilter().catch(exception, host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '用户名不能为空; 密码长度不足',
      data: null
    });
  });

  it('应将领域异常转换为对应的业务错误', () => {
    const filter = new GlobalExceptionFilter();
    const { host, response } = createHost();

    filter.catch(new DomainNotFoundError('管理员'), host);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.NOT_FOUND,
      message: '管理员不存在',
      data: null
    });

    filter.catch(new DomainConflictError('管理员用户名'), host);
    expect(response.json).toHaveBeenLastCalledWith({
      code: HttpCode.CONFLICT,
      message: '管理员用户名已存在',
      data: null
    });
  });

  it('应将 MySQL 重复键异常转换为冲突响应', () => {
    const { host, response } = createHost();
    const error = createQueryFailedError(
      Object.assign(new Error('Duplicate entry'), {
        code: 'ER_DUP_ENTRY',
        sqlMessage: "Duplicate entry 'admin' for key 'uk_admin_username'"
      })
    );

    new GlobalExceptionFilter().catch(error, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.CONFLICT,
      message: '用户名已存在',
      data: null
    });
  });

  it('应将框架默认英文异常转换为中文', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED), host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.UNAUTHORIZED,
      message: '登录状态已失效，请重新登录',
      data: null
    });
    expect(readPayload(response).message).not.toContain('Unauthorized');
  });

  it('应对缺失消息和框架默认英文消息的未认证异常返回同一文案', () => {
    const filter = new GlobalExceptionFilter();
    const withoutMessage = createHost();
    const withDefaultMessage = createHost();
    const expected = {
      code: HttpCode.UNAUTHORIZED,
      message: '登录状态已失效，请重新登录',
      data: null
    };

    filter.catch(new UnauthorizedException(), withoutMessage.host);
    filter.catch(new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED), withDefaultMessage.host);

    expect(withoutMessage.response.json).toHaveBeenCalledWith(expected);
    expect(withDefaultMessage.response.json).toHaveBeenCalledWith(expected);
  });

  it('应为未收录消息的请求内容过大异常返回状态默认文案', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('Payload Too Large', HttpStatus.PAYLOAD_TOO_LARGE), host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '请求内容过大',
      data: null
    });
  });

  it('应为请求方法不被允许异常返回状态默认文案', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('Method Not Allowed', HttpStatus.METHOD_NOT_ALLOWED), host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '请求方法不被允许',
      data: null
    });
  });

  it('应隐藏未知英文客户端异常消息', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('database failure', HttpStatus.BAD_REQUEST), host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '请求参数错误',
      data: null
    });
  });

  it('应隐藏服务端 HttpException 的敏感消息并返回 HTTP 500', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new InternalServerErrorException('数据库密码 secret'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.INTERNAL_SERVER_ERROR,
      message: '服务器内部错误',
      data: null
    });
  });

  it('应记录不包含查询参数的服务端异常上下文', () => {
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    new GlobalExceptionFilter().catch(
      new Error('internal failure'),
      createHost({
        path: '/api/health',
        originalUrl: '/api/health?access_token=secret'
      }).host
    );

    expect(loggerSpy).toHaveBeenCalledWith('GET /api/health Error');
    expect(loggerSpy.mock.calls[0]?.[0]).not.toContain('access_token=secret');
    loggerSpy.mockRestore();
  });

  it('应将非客户端错误状态按服务端异常处理', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('异常状态', HttpStatus.MOVED_PERMANENTLY), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.INTERNAL_SERVER_ERROR,
      message: '服务器内部错误',
      data: null
    });
  });

  it('应为未覆盖的客户端状态码使用安全的通用业务码', () => {
    const { host, response } = createHost();

    new GlobalExceptionFilter().catch(new HttpException('请求被拒绝', 418), host);

    expect(response.json).toHaveBeenCalledWith({
      code: HttpCode.BAD_REQUEST,
      message: '请求被拒绝',
      data: null
    });
  });
});
