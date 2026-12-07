import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { MailConfig } from '@/module/configs/interfaces/config.interface';

import { IMailService, Mail } from './mail.interface';

@Injectable()
export class MailService implements IMailService {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(configService: ConfigService) {
    const { host, port, user, pass, from } = configService.getOrThrow<MailConfig>('app.mail');
    this.from = from;
    this.transporter = createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
    });
  }

  async send(mail: Mail): Promise<void> {
    await this.transporter.sendMail({ from: this.from, ...mail });
  }
}
