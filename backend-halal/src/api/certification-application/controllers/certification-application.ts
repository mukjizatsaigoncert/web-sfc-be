/**
 * certification-application controller
 *
 * - create: verifies a reCAPTCHA v3 token, delegates to the default create,
 *   then (if a valid JWT was sent) links the new entry to the applicant via
 *   a direct Document Service update. `applicant` is marked `private` in the
 *   schema so Strapi's public-input validation rejects it outright if sent
 *   in the request body ("Invalid key applicant") — the internal Document
 *   Service call bypasses that public-input validation entirely. Plain JSON
 *   only — documents are attached in a separate follow-up call to
 *   POST /api/upload (ref/refId/field), since Strapi's core create()
 *   requires `data` to already be a parsed object and never JSON-parses a
 *   multipart `data` field itself. Rate limiting is applied via the
 *   global::rate-limit middleware in routes.
 *
 *   Anonymous submissions (no login) still need a way to attach documents
 *   without letting anyone else attach files to their entry by guessing its
 *   id — so a signed, 5-minute upload token is minted here (see
 *   src/utils/upload-token.ts) and returned in the response.
 *   src/middlewares/restrict-upload.ts requires either this token or
 *   matching applicant ownership before allowing POST /api/upload to
 *   proceed (IDOR fix).
 * - me: returns only the current applicant's own submissions.
 * - partnerList: read-only, Halal-only feed for the Malaysia-partner role
 *   (see backend-halal/src/index.ts PARTNER_MALAYSIA_PERMISSIONS) — no
 *   other role is granted this action.
 */
import { factories } from '@strapi/strapi';
import { verifyRecaptcha } from '../../../utils/recaptcha';
import { mintUploadToken } from '../../../utils/upload-token';

export default factories.createCoreController(
  'api::certification-application.certification-application',
  ({ strapi }) => ({
    async create(ctx) {
      const headerToken = ctx.request.headers['x-recaptcha-token'];
      const bodyToken = (ctx.request.body as any)?.recaptchaToken;
      const token = (Array.isArray(headerToken) ? headerToken[0] : headerToken) || bodyToken;

      const result = await verifyRecaptcha(token as string | undefined, 'certification_application');
      if (!result.success) {
        strapi.log.warn(
          `[certification-application.create] reCAPTCHA rejected ip=${ctx.request.ip} reason=${result.reason} score=${result.score ?? 'n/a'}`
        );
        return ctx.forbidden(
          'Xác thực reCAPTCHA thất bại. Vui lòng tải lại trang và thử lại.'
        );
      }

      const body = ctx.request.body as any;
      if (body?.recaptchaToken !== undefined) {
        delete body.recaptchaToken;
      }
      // Audit fields are staff-only, set later via the admin panel — strip
      // them here so a client can't self-report a site visit / audit result
      // on initial submission. auditorName/auditNotes/auditReport are also
      // schema-private (blocked either way); siteVisitDate isn't, since it
      // must stay public-readable for /me and /partner-list.
      for (const field of ['siteVisitDate', 'auditorName', 'auditNotes', 'auditReport']) {
        if (body?.data?.[field] !== undefined) delete body.data[field];
      }

      const response: any = await super.create(ctx);

      if (ctx.state.user?.id && response?.data?.documentId) {
        await strapi
          .documents('api::certification-application.certification-application')
          .update({
            documentId: response.data.documentId,
            data: { applicant: ctx.state.user.id } as any,
          });
      }

      if (response?.data?.id) {
        response.meta = { ...response.meta, uploadToken: mintUploadToken(response.data.id) };
      }

      return response;
    },

    async me(ctx) {
      if (!ctx.state.user) return ctx.unauthorized('Yêu cầu đăng nhập.');

      const entries = await strapi.documents('api::certification-application.certification-application').findMany({
        filters: { applicant: { id: ctx.state.user.id } },
        sort: { createdAt: 'desc' },
        populate: [],
      });
      const sanitized = await this.sanitizeOutput(entries, ctx);
      return this.transformResponse(sanitized);
    },

    async partnerList(ctx) {
      const entries = await strapi.documents('api::certification-application.certification-application').findMany({
        filters: { category: 'Chứng nhận Halal' },
        sort: { createdAt: 'desc' },
        populate: [],
      });
      const sanitized = await this.sanitizeOutput(entries, ctx);
      return this.transformResponse(sanitized);
    },
  })
);
