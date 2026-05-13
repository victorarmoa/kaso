import { Module } from '@nestjs/common';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { DeadlinesController } from './deadlines.controller';

@Module({
    controllers: [CasesController, DeadlinesController],
    providers: [CasesService],
})
export class CasesModule {}
