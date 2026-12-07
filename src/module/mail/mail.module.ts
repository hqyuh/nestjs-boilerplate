import { Module } from '@nestjs/common';

import { IMailService } from './mail.interface';
import { MailService } from './mail.service';

@Module({
  providers: [{ provide: IMailService, useClass: MailService }],
  exports: [IMailService],
})
export class MailModule {}
