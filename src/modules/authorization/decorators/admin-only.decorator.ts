import { SetMetadata } from '@nestjs/common';
/** 管理员身份限制的元数据键。 */
export const ADMIN_ROLE_KEY = 'adminRole';
/** 标记路由只允许管理员身份访问。 */
export const AdminOnly = () => SetMetadata(ADMIN_ROLE_KEY, true);
