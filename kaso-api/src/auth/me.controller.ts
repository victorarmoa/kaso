import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { AuthUser } from '../common/auth-user.type';

@Controller()
export class MeController {
    @UseGuards(JwtAuthGuard)
    @Get('me')
    getMe(@Req() req: Request & { user: AuthUser }) {
        return req.user;
    }
}
