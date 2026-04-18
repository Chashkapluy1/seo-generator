import { Module } from '@nestjs/common';
import { SeoController } from './seo.controller';
import { FlowiseService } from './flowise.service';

@Module({
  controllers: [SeoController],
  providers: [FlowiseService],
})
export class SeoModule {}
