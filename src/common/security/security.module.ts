import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PasswordTransportService } from './password-transport.service.js';

/** 提供密码传输所需的 RSA 公钥导出与私钥解密能力。 */
@Module({
  imports: [ConfigModule],
  providers: [PasswordTransportService],
  exports: [PasswordTransportService]
})
export class SecurityModule {}
