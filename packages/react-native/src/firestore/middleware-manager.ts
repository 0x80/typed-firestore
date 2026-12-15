type Next<C, R> = (context: C) => R;
type Middleware<C, R> = (context: C, next: Next<C, R>) => R;

/** Keep the chain of an in-flight call stable when registrations change. */
export class MiddlewareManager<C, R> {
  private readonly handler: Next<C, R>;
  private chain: Next<C, R>;
  private readonly entries = new Set<{ middleware: Middleware<C, R> }>();

  constructor(handler: Next<C, R>) {
    this.handler = this.chain = handler;
  }

  private rebuild() {
    this.chain = Array.from(this.entries).reduceRight<Next<C, R>>(
      (next, { middleware }) =>
        (context) =>
          middleware(context, next),
      this.handler,
    );
  }

  use(middleware: Middleware<C, R>) {
    const entry = { middleware };
    this.entries.add(entry);
    this.rebuild();
    return () => {
      if (this.entries.delete(entry)) this.rebuild();
    };
  }

  run(context: C) {
    return this.chain(context);
  }
}
