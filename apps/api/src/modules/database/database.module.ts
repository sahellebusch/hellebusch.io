import {
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
} from "@nestjs/common";
import { DatabaseConnection, type DrizzleClient } from "../../db/index";

export class DrizzleDatabase {
  constructor(readonly db: DrizzleClient) {}
}

export abstract class DatabaseLifecyclePort {
  abstract checkDatabase(): Promise<void>;
  abstract close(): Promise<void>;
}

@Injectable()
export class PgDatabaseLifecycleAdapter
  extends DatabaseLifecyclePort
  implements OnModuleDestroy
{
  constructor(
    @Inject(DatabaseConnection)
    private readonly connection: DatabaseConnection,
  ) {
    super();
  }

  checkDatabase(): Promise<void> {
    return this.connection.checkDatabase();
  }

  close(): Promise<void> {
    return this.connection.close();
  }

  onModuleDestroy(): Promise<void> {
    return this.close();
  }
}

@Module({})
export class DatabaseModule {}

export function registerDatabaseModule(
  connection: DatabaseConnection,
): DynamicModule {
  return {
    global: true,
    module: DatabaseModule,
    providers: [
      { provide: DatabaseConnection, useValue: connection },
      {
        provide: DrizzleDatabase,
        useFactory: (conn: DatabaseConnection) => new DrizzleDatabase(conn.db),
        inject: [DatabaseConnection],
      },
      {
        provide: DatabaseLifecyclePort,
        useClass: PgDatabaseLifecycleAdapter,
      },
    ],
    exports: [DrizzleDatabase, DatabaseLifecyclePort],
  };
}
