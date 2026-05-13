import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import { CasesModule } from './cases/cases.module';
import { QueuesModule } from './queues/queues.module';
import { HealthController } from './health.controller';

@Module({
    imports: [PrismaModule, QueuesModule, AuthModule, UsersModule, CasesModule],
    controllers: [HealthController],
    providers: [],
})
export class AppModule { }
