import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

import {
  DANFSE_ERROR,
  DanfseData,
  DanfseError,
  Field,
  PersonData,
} from '../domain/danfse-xml';
import { DanfseRenderer } from '../domain/ports/danfse-renderer';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const LEFT = 9;
const WIDTH = PAGE_WIDTH - 18;
const TOP = 9;

@Injectable()
export class PdfkitDanfseRenderer implements DanfseRenderer {
  async render(data: DanfseData): Promise<Buffer> {
    const document = new PDFDocument({
      size: 'A4',
      margin: 0,
      autoFirstPage: true,
      compress: true,
      info: { Title: 'DANFSe', Author: 'NFS-e API' },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    const finished = new Promise<Buffer>((resolve, reject) => {
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);
    });
    try {
      this.draw(
        document,
        data,
        await QRCode.toDataURL(
          `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${data.accessKey}`,
          { margin: 0, errorCorrectionLevel: 'M' },
        ),
      );
      document.end();
    } catch (error) {
      document.destroy();
      throw error;
    }
    return finished;
  }

  private draw(pdf: PDFKit.PDFDocument, data: DanfseData, qr: string): void {
    pdf
      .rect(LEFT, TOP, WIDTH, PAGE_HEIGHT - 18)
      .lineWidth(1)
      .stroke('#000000');
    this.panel(
      pdf,
      TOP,
      39,
      'DANFSe v2.0',
      [
        {
          label: 'Documento Auxiliar da NFS-e',
          value:
            data.environment === 'homologation'
              ? 'NFS-e SEM VALIDADE JURÍDICA'
              : '',
        },
      ],
      1,
    );
    pdf
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('NFS-e', LEFT + 12, TOP + 8, { width: 100 });
    if (data.environment === 'homologation')
      pdf
        .fillColor('#c00000')
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('NFS-e SEM VALIDADE JURÍDICA', LEFT + 178, TOP + 26, {
          width: 260,
          align: 'center',
        })
        .fillColor('#000000');
    pdf
      .font('Helvetica')
      .fontSize(7)
      .text(data.municipality, LEFT + 440, TOP + 8, { width: 126 });
    pdf
      .fontSize(6)
      .text(
        data.environment === 'homologation'
          ? 'Ambiente: Homologação'
          : 'Ambiente: Produção',
        LEFT + 440,
        TOP + 24,
        { width: 126 },
      );

    const idFields: Field[] = [
      { label: 'CHAVE DE ACESSO DA NFS-E', value: data.accessKey },
      { label: 'NÚMERO DA NFS-E', value: data.number },
      { label: 'COMPETÊNCIA', value: data.competence },
      { label: 'EMISSÃO DA NFS-E', value: data.processedAt },
      { label: 'NÚMERO DA DPS', value: data.dpsNumber },
      { label: 'SÉRIE DA DPS', value: data.series },
      { label: 'EMISSÃO DA DPS', value: data.issuedAt },
      { label: 'EMITENTE', value: data.issuer },
      { label: 'SITUAÇÃO', value: data.status },
      { label: 'FINALIDADE', value: data.purpose },
    ];
    this.panel(pdf, TOP + 39, 95, 'IDENTIFICAÇÃO DA NFS-E', idFields, 3, 450);
    pdf.image(qr, LEFT + WIDTH - 69, TOP + 47, { width: 54, height: 54 });
    pdf
      .font('Helvetica')
      .fontSize(5)
      .text(
        'A autenticidade desta NFS-e pode ser verificada pela leitura do QR Code ou consulta da chave no portal nacional.',
        LEFT + WIDTH - 113,
        TOP + 104,
        { width: 103, align: 'center' },
      );

    let y = TOP + 134;
    y = this.person(pdf, y, 78, 'PRESTADOR / FORNECEDOR', data.provider);
    y = this.person(pdf, y, 69, 'TOMADOR / ADQUIRENTE', data.taker);
    y = this.person(pdf, y, 47, 'DESTINATÁRIO DA OPERAÇÃO', data.recipient);
    y = this.person(pdf, y, 47, 'INTERMEDIÁRIO DA OPERAÇÃO', data.intermediary);
    y = this.panel(pdf, y, 103, 'SERVIÇO PRESTADO', data.service, 4);
    pdf
      .font('Helvetica-Bold')
      .fontSize(6)
      .text('Descrição do serviço', LEFT + 6, y - 59, { width: WIDTH - 12 });
    this.fit(pdf, data.serviceDescription, LEFT + 6, y - 48, WIDTH - 12, 43, 7);
    y = this.panel(
      pdf,
      y,
      61,
      'TRIBUTAÇÃO MUNICIPAL (ISSQN)',
      data.municipalTaxes,
      4,
    );
    y = this.panel(
      pdf,
      y,
      49,
      'TRIBUTAÇÃO FEDERAL (EXCETO CBS)',
      data.federalTaxes,
      3,
    );
    y = this.panel(pdf, y, 67, 'TRIBUTAÇÃO IBS / CBS', data.ibsCbsTaxes, 4);
    y = this.panel(pdf, y, 52, 'VALOR TOTAL DA NFS-E', data.totals, 4);
    y = this.panel(pdf, y, 62, 'INFORMAÇÕES COMPLEMENTARES', [], 1);
    this.fit(
      pdf,
      data.additionalInformation,
      LEFT + 7,
      y - 43,
      WIDTH - 14,
      36,
      7,
    );
    if (y > PAGE_HEIGHT - 9) {
      throw new DanfseError(DANFSE_ERROR.LAYOUT_OVERFLOW);
    }
  }

  private person(
    pdf: PDFKit.PDFDocument,
    y: number,
    height: number,
    title: string,
    person: PersonData | null,
  ): number {
    return this.panel(
      pdf,
      y,
      height,
      title,
      person?.fields ?? [
        { label: 'Identificação', value: 'Não identificado na NFS-e' },
      ],
      4,
    );
  }

  private panel(
    pdf: PDFKit.PDFDocument,
    y: number,
    height: number,
    title: string,
    fields: Field[],
    columns: number,
    usableWidth = WIDTH,
  ): number {
    pdf
      .save()
      .rect(LEFT, y, WIDTH, height)
      .lineWidth(0.5)
      .stroke('#000000')
      .restore();
    pdf
      .save()
      .rect(LEFT + 0.5, y + 0.5, usableWidth - 1, 13)
      .fill('#f2f2f2')
      .restore();
    pdf
      .fillColor('#000000')
      .font('Helvetica-Bold')
      .fontSize(7)
      .text(title, LEFT + 5, y + 3, { width: usableWidth - 10, height: 10 });
    const available = height - 17;
    const lines = Math.max(1, Math.ceil(fields.length / columns));
    const cellHeight = available / lines;
    const cellWidth = (usableWidth - 10) / columns;
    fields.forEach((field, index) => {
      const row = Math.floor(index / columns);
      const col = index % columns;
      const x = LEFT + 5 + col * cellWidth;
      const fieldY = y + 16 + row * cellHeight;
      pdf
        .font('Helvetica-Bold')
        .fontSize(6)
        .text(field.label, x, fieldY, {
          width: cellWidth - 5,
          height: 8,
          ellipsis: true,
        });
      this.fit(
        pdf,
        field.value,
        x,
        fieldY + 9,
        cellWidth - 6,
        Math.max(5, cellHeight - 10),
        7,
      );
    });
    return y + height;
  }

  private fit(
    pdf: PDFKit.PDFDocument,
    content: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
  ): void {
    if (!content) return;
    pdf
      .font('Helvetica')
      .fontSize(size)
      .text(content, x, y, { width, height, ellipsis: true, lineBreak: false });
  }
}
