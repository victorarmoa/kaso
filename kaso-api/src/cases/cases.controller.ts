import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Patch,
    Post,
    Query,
    Req,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { Request } from 'express';
import { CasesService } from './cases.service';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { AuthUser } from '../common/auth-user.type';
import { UpdateCaseDto } from './dto/update-case.dto';
import { AdvanceCaseDto } from './dto/advance-case.dto';
import { CreateDeadlineDto } from './dto/create-deadline.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';

const storageDir = process.env.STORAGE_DIR || path.resolve(process.cwd(), 'storage', 'pdfs');
if (!fs.existsSync(storageDir)) {
    fs.mkdirSync(storageDir, { recursive: true });
}

@UseGuards(JwtAuthGuard)
@Controller('cases')
export class CasesController {
    constructor(private readonly casesService: CasesService) {}

    @Get()
    async listCases(
        @Query('status') status?: string,
        @Query('q') q?: string,
        @Query('updatedAfter') updatedAfter?: string,
    ) {
        return this.casesService.listCases({ status, q, updatedAfter });
    }

    @Post('upload')
    @UseInterceptors(
        FileInterceptor('file', {
            storage: diskStorage({
                destination: storageDir,
                filename: (_req, file, cb) => {
                    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
                    const fileName = `${Date.now()}-${Math.floor(Math.random() * 1000000)}${ext}`;
                    cb(null, fileName);
                },
            }),
            fileFilter: (_req, file, cb) => {
                if (file.mimetype !== 'application/pdf') {
                    cb(new BadRequestException('Only PDF files are allowed'), false);
                    return;
                }
                cb(null, true);
            },
            limits: {
                fileSize: 25 * 1024 * 1024,
            },
        }),
    )
    async uploadCase(@UploadedFile() file: Express.Multer.File, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.uploadCase(req.user, file);
    }

    @Post(':id/claim')
    async claimCase(@Param('id') caseId: string, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.claimCase(caseId, req.user);
    }

    @Patch(':id')
    async updateCase(
        @Param('id') caseId: string,
        @Body() dto: UpdateCaseDto,
        @Req() req: Request & { user: AuthUser },
    ) {
        return this.casesService.updateCase(caseId, req.user, dto);
    }

    @Post(':id/advance')
    async advanceCase(
        @Param('id') caseId: string,
        @Body() dto: AdvanceCaseDto,
        @Req() req: Request & { user: AuthUser },
    ) {
        return this.casesService.advanceCase(caseId, req.user, dto ?? {});
    }

    @Post(':id/confirm-extraction')
    async confirmExtraction(@Param('id') caseId: string, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.confirmExtraction(caseId, req.user);
    }

    @Post(':id/reprocess-extraction')
    async reprocessExtraction(@Param('id') caseId: string, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.reprocessExtraction(caseId, req.user);
    }

    @Delete(':id/cancel-creation')
    async cancelCaseCreation(@Param('id') caseId: string, @Req() req: Request & { user: AuthUser }) {
        return this.casesService.cancelCaseCreation(caseId, req.user);
    }

    @Post(':id/deadlines')
    async addDeadline(
        @Param('id') caseId: string,
        @Body() dto: CreateDeadlineDto,
        @Req() req: Request & { user: AuthUser },
    ) {
        return this.casesService.addDeadline(caseId, req.user, dto);
    }

    @Get(':id/events')
    async getCaseEvents(@Param('id') caseId: string, @Query('after') after?: string) {
        return this.casesService.getCaseEvents(caseId, after);
    }
}
