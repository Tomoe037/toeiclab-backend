import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { DevUserGuard } from './dev-user.guard';
import type { PersonalizedRequest } from './dev-user.guard';
import {
  CreateVocabularySetDto,
  CreateVocabularyWordDto,
  UpdateVocabularySetDto,
  UpdateVocabularyWordDto,
} from './vocabulary.dto';
import { VOCABULARY_EXCEL_MAX_BYTES } from './vocabulary-excel';
import type { VocabularyExcelFile } from './vocabulary-excel';
import { VocabularyService } from './vocabulary.service';

@Controller('api/personalized')
@UseGuards(DevUserGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class PersonalizedController {
  constructor(private readonly service: VocabularyService) {}

  @Get('sets')
  listSets(@Req() request: PersonalizedRequest) {
    return this.service.listSets(request.userId);
  }

  @Post('sets')
  createSet(
    @Req() request: PersonalizedRequest,
    @Body() dto: CreateVocabularySetDto,
  ) {
    return this.service.createSet(request.userId, dto);
  }

  @Get('sets/:id')
  getSet(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.getSet(request.userId, id);
  }

  @Patch('sets/:id')
  updateSet(
    @Req() request: PersonalizedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateVocabularySetDto,
  ) {
    return this.service.updateSet(request.userId, id, dto);
  }

  @Delete('sets/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteSet(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.deleteSet(request.userId, id);
  }

  @Get('sets/:id/words')
  listWords(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.listWords(request.userId, id);
  }

  @Post('sets/:id/words')
  addWord(
    @Req() request: PersonalizedRequest,
    @Param('id') id: string,
    @Body() dto: CreateVocabularyWordDto,
  ) {
    return this.service.addWord(request.userId, id, dto);
  }

  @Post('sets/:id/import')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: VOCABULARY_EXCEL_MAX_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 32,
      },
    }),
  )
  importExcel(
    @Req() request: PersonalizedRequest,
    @Param('id') id: string,
    @Body('mode') mode: unknown,
    @UploadedFile() file?: VocabularyExcelFile,
  ) {
    return this.service.importExcel(request.userId, id, file, mode);
  }

  @Post('sets/:id/analyze')
  @HttpCode(HttpStatus.OK)
  analyzeSet(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.analyzeSet(request.userId, id);
  }

  @Get('sets/:id/analysis')
  async getSetAnalysis(
    @Req() request: PersonalizedRequest,
    @Param('id') id: string,
    @Res() response: Response,
  ): Promise<void> {
    const analysis = await this.service.getSetAnalysis(request.userId, id);
    response.status(HttpStatus.OK).json(analysis);
  }

  @Post('words/:id/enrich')
  @HttpCode(HttpStatus.OK)
  enrichWord(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.enrichWord(request.userId, id);
  }

  @Patch('words/:id')
  updateWord(
    @Req() request: PersonalizedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateVocabularyWordDto,
  ) {
    return this.service.updateWord(request.userId, id, dto);
  }

  @Delete('words/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteWord(@Req() request: PersonalizedRequest, @Param('id') id: string) {
    return this.service.deleteWord(request.userId, id);
  }
}
