export const IMailService = Symbol('IMailService');

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface IMailService {
  send(mail: Mail): Promise<void>;
}
