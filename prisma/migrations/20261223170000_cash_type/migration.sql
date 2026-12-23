-- Cash is a third way donations come in, next to bKash and bank.
ALTER TYPE "AccountType" ADD VALUE 'CASH';
ALTER TYPE "PaymentChannel" ADD VALUE 'CASH';
