import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { QueryCatalog } from "../../modules/catalog/application/use-cases/query-catalog.js";
import {
  describeDivisionCalendar,
  resolveSelectedWorldDate
} from "../../modules/world-initialization/domain/world-calendar.js";
import { requireAuthenticatedPrincipal } from "./auth-routes.js";

export function registerCatalogSelectionRoutes(
  server: FastifyInstance,
  catalog: QueryCatalog,
  authApplication: AuthApplication
): void {
  const authenticate = requireAuthenticatedPrincipal(authApplication);

  server.get("/catalog/selection/countries", { preHandler: authenticate }, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    const catalogVersion = await catalog.getActiveCatalogVersion();
    if (!catalogVersion) return reply.send({ catalogVersion: null, countries: [] });
    return reply.send({ catalogVersion, countries: await catalog.listCountriesWithDivisions() });
  });

  server.get<{
    Querystring: {
      countryId: string;
      divisionId?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    };
  }>(
    "/catalog/selection/clubs",
    {
      preHandler: authenticate,
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          required: ["countryId"],
          properties: {
            countryId: { type: "string", minLength: 1, maxLength: 200 },
            divisionId: { type: "string", minLength: 1, maxLength: 200 },
            search: { type: "string", maxLength: 80 },
            page: { type: "integer", minimum: 1, default: 1 },
            pageSize: { type: "integer", minimum: 1, maximum: 50, default: 20 }
          }
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const catalogVersion = await catalog.getActiveCatalogVersion();
      if (!catalogVersion) return reply.send({ catalogVersion: null, items: [], page: 1, pageSize: 20, total: 0 });
      const result = await catalog.listClubs({
        countryId: request.query.countryId,
        divisionId: request.query.divisionId,
        nameContains: request.query.search,
        page: request.query.page,
        pageSize: request.query.pageSize
      });
      return reply.send({ catalogVersion, ...result });
    }
  );

  server.get<{ Params: { clubId: string } }>(
    "/catalog/selection/clubs/:clubId/preview",
    {
      preHandler: authenticate,
      schema: {
        params: {
          type: "object",
          required: ["clubId"],
          properties: { clubId: { type: "string", minLength: 1, maxLength: 200 } }
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      try {
        const reference = await catalog.getClubCalendarReference(request.params.clubId);
        const catalogVersion = await catalog.getActiveCatalogVersion();
        if (!reference || !catalogVersion) return reply.code(404).send({ error: "catalog_club_not_found" });
        const calendarReference = {
          competitionSeason: reference.competitionSeason,
          extraFields: reference.extraFields
        };
        const calendar = describeDivisionCalendar(calendarReference);
        if (calendar.type === "unknown") return reply.code(422).send({ error: "calendar_type_unavailable" });
        return reply.send({
          catalogVersion,
          club: {
            id: reference.clubId,
            name: reference.clubName,
            countryId: reference.countryId,
            countryName: reference.countryName,
            divisionId: reference.divisionId,
            divisionName: reference.divisionName
          },
          calendarType: calendar.type,
          worldDate: resolveSelectedWorldDate(calendarReference),
          availability: "calendar_available_sports_coverage_may_be_incomplete"
        });
      } catch (error) {
        if (error instanceof Error && error.message === "CALENDAR_TYPE_UNSUPPORTED") {
          return reply.code(422).send({ error: "calendar_type_unavailable" });
        }
        if (error instanceof Error && ["CALENDAR_START_MONTH_INVALID", "CALENDAR_SEASON_INVALID", "CALENDAR_METADATA_INVALID"].includes(error.message)) {
          return reply.code(422).send({ error: "calendar_data_invalid" });
        }
        throw error;
      }
    }
  );
}
