import { CalldataContext, CalldataProvider, PreparedCalldata } from "./calldata-provider";

interface ManualStaticOptions {
  to?: string;
  data?: string;
  valueWei?: string;
}

export class ManualStaticCalldataProvider implements CalldataProvider {
  name = "manual-static";

  constructor(private readonly options: ManualStaticOptions) {}

  async prepare(_context: CalldataContext): Promise<PreparedCalldata | null> {
    if (!this.options.to || !this.options.data) {
      return null;
    }

    return {
      to: this.options.to,
      data: this.options.data,
      value: BigInt(this.options.valueWei ?? "0"),
    };
  }
}
