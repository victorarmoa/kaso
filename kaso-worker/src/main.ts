import { NestFactory } from '@nestjs/core';
import * as fs from 'fs';
import { WorkerModule } from './worker.module';

async function bootstrap() {
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        const tmpPath = '/tmp/gcp-sa.json';
        fs.writeFileSync(tmpPath, process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
        process.env.GOOGLE_APPLICATION_CREDENTIALS = tmpPath;
    }

    await NestFactory.createApplicationContext(WorkerModule);
}
bootstrap();
