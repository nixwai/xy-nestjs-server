import { BadRequestException } from '@nestjs/common';
import { HttpCode } from '../enums/index.js';

/** 携带可公开业务明细的客户端业务异常，业务码固定为 BAD_REQUEST。 */
export abstract class PublicBusinessException<T extends object> extends BadRequestException {
  readonly #publicDetails: Readonly<T>;

  protected constructor(message: string, safeDetails: T) {
    super(message);
    this.#publicDetails = Object.freeze(safeDetails);
  }

  /** 业务码固定为 BAD_REQUEST。 */
  get code(): HttpCode.BAD_REQUEST {
    return HttpCode.BAD_REQUEST;
  }

  /** 构造时冻结的可公开业务明细。 */
  get details(): Readonly<T> {
    return this.#publicDetails;
  }

  /** 返回与 details 相同的可公开业务明细。 */
  get data(): Readonly<T> {
    return this.#publicDetails;
  }
}
