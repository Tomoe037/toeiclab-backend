import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthIdentity, User } from './auth.entities';
import { AuthLimitGuard, SessionGuard } from './auth.guards';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([User, AuthIdentity])],
  controllers: [AuthController],
  providers: [AuthService, AuthRepository, SessionGuard, AuthLimitGuard],
  exports: [SessionGuard, AuthService],
})
export class AuthModule {}
