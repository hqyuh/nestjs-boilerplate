import { PaginateQuery } from 'nestjs-paginate';
import { DeepPartial, FindOptionsWhere } from 'typeorm';

import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserByIdDto } from '../dto/update-user-by-id.dto';
import { UserEntity } from '../entities/user.entity';

/**
 * Nest cannot inject an interface: TypeScript erases it at runtime.
 * This Symbol is the runtime DI token used with `@Inject(IUserService)`
 * and `{ provide: IUserService, useClass: UserService }`.
 */
export const IUserService = Symbol('IUserService');

export interface IUserService {
  validateUserByEmailPassword(email: string, password: string): Promise<UserEntity>;
  validateUserById(id: string): Promise<UserEntity>;
  createUser(createUserDto: CreateUserDto): Promise<UserEntity>;
  getAllUserPaginated(query: PaginateQuery): Promise<IPaginationResponse<UserEntity>>;
  getOneUserById(id: string): Promise<UserEntity>;
  removeUserById(id: string): Promise<UserEntity>;
  updateUserById(id: string, updateUserDto: UpdateUserByIdDto): Promise<UserEntity>;
  create(data: DeepPartial<UserEntity>): Promise<UserEntity>;
  getOne(options: FindOptions<UserEntity>): Promise<UserEntity | null>;
  getUserWithCredentials(where: FindOptionsWhere<UserEntity>): Promise<UserEntity | null>;
}
