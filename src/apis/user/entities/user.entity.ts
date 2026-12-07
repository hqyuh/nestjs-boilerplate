import { hash } from 'argon2';
import { Exclude } from 'class-transformer';
import { BeforeInsert, BeforeUpdate, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { OAuthAccountEntity } from '@/apis/auth/entities/oauth-account.entity';
import { UserSessionEntity } from '@/apis/auth/entities/user-session.entity';
import { RoleEntity } from '@/apis/roles/entities/role.entity';
import { BaseUuidEntity } from '@/common/base/base-uuid.entity';

@Entity({ name: 'user' })
export class UserEntity extends BaseUuidEntity {
  @Column({ unique: true, type: 'varchar' })
  email: string;

  @Index()
  @Column({ name: 'first_name', type: 'varchar', nullable: true })
  firstName: string | null;

  @Column({ name: 'middle_name', type: 'varchar', nullable: true })
  middleName: string | null;

  @Index()
  @Column({ name: 'last_name', type: 'varchar', nullable: true })
  lastName: string | null;

  @Exclude()
  @Column({ name: 'password', type: 'text', nullable: true, select: false })
  password: string | null;

  @Column({ name: 'phone_number', type: 'varchar', nullable: true })
  phoneNumber: string | null;

  @Column({ name: 'avatar_url', type: 'varchar', nullable: true })
  avatarUrl: string | null;

  @Column({ name: 'email_verified_at', type: 'timestamp', nullable: true })
  emailVerifiedAt: Date | null;

  @Column({ name: 'role_id', type: 'uuid', nullable: true })
  roleId: string | null;

  @ManyToOne(() => RoleEntity, { nullable: true, eager: true })
  @JoinColumn({ name: 'role_id' })
  role?: RoleEntity | null;

  @OneToMany(
    () => OAuthAccountEntity,
    (oauthAccount) => oauthAccount.user
  )
  oauthAccounts: OAuthAccountEntity[];

  @OneToMany(
    () => UserSessionEntity,
    (session) => session.user
  )
  sessions: UserSessionEntity[];

  /**
   * Hash the password before saving/updating the user to the database
   */
  @BeforeInsert()
  @BeforeUpdate()
  async beforePersist() {
    if (this.password) {
      this.password = await hash(this.password);
    }
  }
}
