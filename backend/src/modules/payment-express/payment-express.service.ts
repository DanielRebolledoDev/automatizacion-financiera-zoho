import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentMode } from '@prisma/client';
import { isValidRut, normalizeRut } from '../../common/utils/rut.util';
import { CUSTOMER_DATA_PROVIDER } from '../customer-data/customer-data.constants';
import type {
  CustomerDataProvider,
  PaymentExpressDebtSummary,
} from '../customer-data/interfaces/customer-data-provider.interface';
import { PaymentsService } from '../payments/payments.service';
import { DebtQueryMetricsService } from './debt-query-metrics.service';
import { PaymentExpressRutDto } from './dto/payment-express-rut.dto';

@Injectable()
export class PaymentExpressService {
  constructor(
    @Inject(CUSTOMER_DATA_PROVIDER)
    private readonly customerDataProvider: CustomerDataProvider,
    private readonly paymentsService: PaymentsService,
    private readonly metrics?: DebtQueryMetricsService,
  ) {}

  async getSummary(paymentExpressRutDto: PaymentExpressRutDto) {
    const normalizedRut = this.validateAndNormalizeRut(
      paymentExpressRutDto.rut,
    );

    // Solo el resumen solicitado por el cliente. payDebt revalida por separado.
    const startedAt = new Date();
    let summary: PaymentExpressDebtSummary | null;
    try {
      summary =
        await this.customerDataProvider.getPaymentExpressSummaryByRut(
          normalizedRut,
        );
    } catch (error) {
      this.metrics?.record(normalizedRut, 'ERROR', startedAt);
      throw error;
    }

    this.metrics?.record(
      normalizedRut,
      !summary ? 'NOT_FOUND' : summary.totalDebt > 0 ? 'WITH_DEBT' : 'NO_DEBT',
      startedAt,
    );

    if (!summary) {
      throw new NotFoundException(
        'No se encontró deuda asociada al RUT ingresado.',
      );
    }

    return {
      message: 'Resumen de deuda express obtenido correctamente.',
      totalDebt: summary.totalDebt,
      overdueDebt: summary.overdueDebt,
      canPayOverdue: summary.overdueDebt > 0,
      currency: summary.currency,
      canPay: summary.canPay,
    };
  }

  async payTotal(paymentExpressRutDto: PaymentExpressRutDto) {
    return this.payDebt(paymentExpressRutDto, PaymentMode.TOTAL_DEBT);
  }

  async payOverdue(paymentExpressRutDto: PaymentExpressRutDto) {
    return this.payDebt(paymentExpressRutDto, PaymentMode.OVERDUE_DEBT);
  }

  private async payDebt(
    paymentExpressRutDto: PaymentExpressRutDto,
    mode: typeof PaymentMode.TOTAL_DEBT | typeof PaymentMode.OVERDUE_DEBT,
  ) {
    const normalizedRut = this.validateAndNormalizeRut(
      paymentExpressRutDto.rut,
    );

    /*
     * Volvemos a consultar Zoho justo antes de generar el pago.
     *
     * Así evitamos usar una deuda que el usuario vio hace varios minutos
     * y que pudo haber cambiado mientras tanto.
     */
    const summary =
      await this.customerDataProvider.getPaymentExpressSummaryByRut(
        normalizedRut,
      );

    if (!summary) {
      throw new NotFoundException(
        'No se encontró deuda asociada al RUT ingresado.',
      );
    }

    const amount =
      mode === PaymentMode.OVERDUE_DEBT
        ? summary.overdueDebt
        : summary.totalDebt;
    if (!summary.canPay || !Number.isSafeInteger(amount) || amount <= 0) {
      throw new BadRequestException(
        mode === PaymentMode.OVERDUE_DEBT
          ? 'El cliente no posee deuda vencida para pagar.'
          : 'El cliente no posee deuda pendiente para pagar.',
      );
    }

    const expectedAmount = amount;

    const paymentResult = await this.paymentsService.createPayment(
      {
        customerId: summary.customerId,
        mode,
      },
      {
        expectedAmount,
      },
    );

    return {
      message: paymentResult.reused
        ? 'Ya existe un pago express activo para esta deuda.'
        : 'Pago express generado correctamente.',
      reused: paymentResult.reused,
      payment: {
        id: paymentResult.payment.id,
        amount: paymentResult.payment.amount,
        currency: paymentResult.payment.currency,
        status: paymentResult.payment.status,
        paymentUrl: paymentResult.payment.khipuPaymentUrl,
        expiresAt: paymentResult.payment.expiresAt,
      },
    };
  }

  async getPaymentResult(paymentId: string) {
    const payment = await this.paymentsService.findPaymentStatusById(paymentId);

    return {
      message: 'Resultado de pago obtenido correctamente.',
      payment: {
        id: payment.payment.id,
        khipuPaymentId: payment.payment.khipuPaymentId ?? null,
        amount: payment.payment.amount,
        currency: payment.payment.currency,
        status: payment.payment.status,
        paymentUrl: payment.payment.khipuPaymentUrl,
        expiresAt: payment.payment.expiresAt,
        paidAt: payment.payment.paidAt,
        createdAt: payment.payment.createdAt,
        updatedAt: payment.payment.updatedAt,
      },
    };
  }

  private validateAndNormalizeRut(rut: string): string {
    const normalizedRut = normalizeRut(rut);

    if (!isValidRut(normalizedRut)) {
      throw new BadRequestException('El RUT ingresado no es válido.');
    }

    return normalizedRut;
  }
}
