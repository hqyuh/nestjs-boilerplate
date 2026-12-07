import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoleEntity } from '@/apis/roles/entities/role.entity';
import { AbilityModule } from '@/module/ability/ability.module';
import { CacheModule } from '@/module/cache/cache.module';

import { UserEntity } from './entities/user.entity';
import { IUserService } from './interface/user.interface';
import { UserController } from './user.controller';
import { UserRepository } from './user.repository';
import { UserService } from './user.service';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, RoleEntity]), CacheModule, AbilityModule],
  controllers: [UserController],
  providers: [
    UserRepository,
    {
      provide: IUserService,
      useClass: UserService,
    },
  ],
  exports: [IUserService],
})
export class UserModule {}
