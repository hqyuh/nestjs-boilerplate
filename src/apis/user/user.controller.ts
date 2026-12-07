import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Paginate, PaginateQuery } from 'nestjs-paginate';
import { ApiController, ApiCreate, ApiDelete, ApiGetAll, ApiGetOne, ApiUpdate } from '@/common/base/base.swagger';
import { User } from '@/common/decorator/user.decorator';
import { CheckAbilities } from '@/module/ability/abilities.decorator';
import { AbilitiesGuard } from '@/module/ability/abilities.guard';

import { AuthStrategy } from '../auth/auth.const';
import { PermissionEnum } from '../permissions/permission.enum';
import { RoleEnum } from '../roles/roles.enum';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserByIdDto } from './dto/update-user-by-id.dto';
import { UserEntity } from './entities/user.entity';
import { IUserService } from './interface/user.interface';
import { userPaginateConfig } from './user.paginate';

@Controller({ path: 'user' })
@ApiController('User')
@ApiBearerAuth('accessToken')
export class UserController {
  constructor(@Inject(IUserService) private readonly userService: IUserService) {}

  @Post()
  @ApiCreate(UserEntity, 'User')
  @UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)
  @CheckAbilities({ action: PermissionEnum.CREATE, subject: UserEntity })
  create(@Body() createUserDto: CreateUserDto) {
    return this.userService.createUser(createUserDto);
  }

  @Get()
  @ApiGetAll(UserEntity, 'User', userPaginateConfig)
  @UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)
  @CheckAbilities({ action: PermissionEnum.GET, subject: 'all' })
  getAll(@Paginate() query: PaginateQuery) {
    return this.userService.getAllUserPaginated(query);
  }

  @Get(':id')
  @ApiGetOne(UserEntity, 'User')
  @UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)
  @CheckAbilities({ action: PermissionEnum.GET, subject: UserEntity })
  getOne(@Param('id') id: string) {
    return this.userService.getOneUserById(id);
  }

  @Patch(':id')
  @ApiUpdate(UserEntity, 'User')
  @UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)
  @CheckAbilities({ action: PermissionEnum.UPDATE, subject: UserEntity })
  update(@User() user: UserJwtPayload, @Param('id') id: string, @Body() updateUserDto: UpdateUserByIdDto) {
    // The ability check lets users update themselves, which must not include choosing their own role.
    if (updateUserDto.roleId !== undefined && user.role !== RoleEnum.ADMIN) {
      throw new ForbiddenException('Only an admin can change a role');
    }
    return this.userService.updateUserById(id, updateUserDto);
  }

  @Delete(':id')
  @ApiDelete(UserEntity, 'User')
  @UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)
  @CheckAbilities({ action: PermissionEnum.DELETE, subject: UserEntity })
  remove(@Param('id') id: string) {
    return this.userService.removeUserById(id);
  }
}
