import { BadRequestException } from '@nestjs/common';

/**
 * 返回偏移指定秒数后的新时间，不修改传入时间。
 *
 * @param date - 基准时间。
 * @param seconds - 需要增加的秒数，可为负数。
 * @returns 偏移后的新时间对象。
 */
export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

/** 拒绝起点晚于终点的日期查询范围。 */
export function assertDateRange(from?: string, to?: string): void {
  if (from && to && new Date(from) > new Date(to)) throw new BadRequestException('开始时间不能晚于结束时间');
}
