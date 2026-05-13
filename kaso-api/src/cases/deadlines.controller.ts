import { Body, Controller, Delete, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { AuthUser } from '../common/auth-user.type';
import { UpdateDeadlineDto } from './dto/update-deadline.dto';
import { CasesService } from './cases.service';

@UseGuards(JwtAuthGuard)
@Controller('deadlines')
export class DeadlinesController {
    constructor(private readonly casesService: CasesService) {}

    @Patch(':id')
    async updateDeadline(
        @Param('id') deadlineId: string,
        @Body() dto: UpdateDeadlineDto,
        @Req() req: Request & { user: AuthUser },
    ) {
        return this.casesService.updateDeadline(deadlineId, req.user, dto);
    }

    @Delete(':id')
    async deleteDeadline(@Param('id') deadlineId: string, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.deleteDeadline(deadlineId, req.user);
    }
}

