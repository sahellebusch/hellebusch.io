# Develop#Ddd

Launchpad for Domain and Subdomain work in `apps/api/src/domains/`.
The target design is the [Domain Driven Architecture guide](../../../../../documentation/Architecture/Domain%20Driven%20Architecture.md).
The binding rules live in [`.cursor/rules/ddd/`](../../../../rules/ddd/) and [`.cursor/rules/api/ddd-bindings.mdc`](../../../../rules/api/ddd-bindings.mdc). Load only the subtopic you need.

| Subtopic                       | Reference                                            | Use when                                                                                |
| ------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Develop#Ddd/DomainDoctor`     | [ddd/domain-doctor.md](ddd/domain-doctor.md)         | Audit a Domain's folder layout, imports, module wiring, ports, and layer isolation      |
| `Develop#Ddd/MigrateDomain`    | [ddd/migrate-domain.md](ddd/migrate-domain.md)       | Extract or migrate legacy backend files into `apps/api/src/domains/<domain>/`           |
| `Develop#Ddd/StructureFitness` | [ddd/structure-fitness.md](ddd/structure-fitness.md) | Verify Nest module composition, file placement, and tier DAG edges                      |
| `Develop#Ddd/OptimizeDomain`   | [ddd/optimize-domain.md](ddd/optimize-domain.md)     | Refine an existing Domain or evaluate whether an internal cluster warrants a Subdomain  |
| `Develop#Ddd/OrpcApis`         | [ddd/orpc-apis.md](ddd/orpc-apis.md)                 | Add or update a Domain-owned, contract-first oRPC procedure                             |
| `Develop#Ddd/Authorization`    | [ddd/authorization.md](ddd/authorization.md)         | Enforce household session ownership, confirmation boundaries, or resource authorization |

## Related rules

- [domain-ownership.mdc](../../../../rules/ddd/domain-ownership.mdc): Domains, Subdomains, tiers, boundaries, data ownership
- [directory-structure.mdc](../../../../rules/ddd/directory-structure.mdc): folder layout, placement, file names
- [domain-layer.mdc](../../../../rules/ddd/domain-layer.mdc): entities, aggregates, value objects, domain services
- [services-and-ports.mdc](../../../../rules/ddd/services-and-ports.mdc): application services, orchestrators, ports, call flows
- [application-layer.mdc](../../../../rules/ddd/application-layer.mdc): session scoping, tools, mappers, concurrency
- [cqrs-patterns.mdc](../../../../rules/ddd/cqrs-patterns.mdc): cross-domain commands, queries, and handlers
- [infrastructure-layer.mdc](../../../../rules/ddd/infrastructure-layer.mdc): adapters, Drizzle persistence, row mapping
- [error-handling.mdc](../../../../rules/ddd/error-handling.mdc): domain errors and boundary translation
- [orpc-apis.mdc](../../../../rules/ddd/orpc-apis.mdc): contracts and oRPC controllers
- [ddd-bindings.mdc](../../../../rules/api/ddd-bindings.mdc): `@house/api` guards, session cookies, Drizzle setup, entrypoints

## Related skills

- Cross-domain commands, queries, and handlers: [cqrs.md](cqrs.md) (`Develop#Cqrs`)
- Repository port option types (`Where`, `WhereUnique`, `NonEmptyWhere`, named `FindOne*Options` / `Delete*Options`): [repository-query-types.md](repository-query-types.md) (`Develop#RepositoryQueryTypes`)
- Drizzle repository adapters (`toDomain` / `toRecord`, optimistic concurrency, integration tests): [drizzle-adapters.md](drizzle-adapters.md) (`Develop#DrizzleAdapters`)
- Testing in `@house/api`: [testing.md](testing.md) (`Develop#NestTesting`)
