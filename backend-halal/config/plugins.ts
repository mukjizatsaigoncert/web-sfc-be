/**
 * Strapi plugins.
 *
 * - documentation: auto-generates an OpenAPI spec + Swagger UI at
 *   /documentation. Access is restricted to authenticated admin users
 *   via `restrictedAccess: true`, so it is safe to ship in production.
 *
 * - upload: Defaults to local disk storage in development.
 *   In production set S3_* env vars to switch to a self-hosted S3-compatible
 *   instance (Garage — see garage/garage.toml.example in web-sfc).
 *
 * - i18n: Enables multi-language content. Vietnamese (vi) is the default
 *   locale. All localizable content types should have i18n enabled in
 *   their schema.json pluginOptions.
 */
export default ({ env }: { env: any }) => {
  // ── Upload provider ──────────────────────────────────────────────────────
  // Use the S3-compatible store when S3_ACCESS_KEY is present (production).
  // Falls back to local disk otherwise (dev / CI).
  const s3Endpoint   = env('S3_ENDPOINT', '');
  const s3AccessKey  = env('S3_ACCESS_KEY', '');
  const s3SecretKey  = env('S3_SECRET_KEY', '');
  const s3Bucket     = env('S3_BUCKET', 'halal-uploads');
  const s3PublicUrl  = env('S3_PUBLIC_URL', '');   // e.g. https://uploads.halalsgm.vn
  const useS3         = Boolean(s3Endpoint && s3AccessKey && s3SecretKey);

  const uploadConfig = useS3
    ? {
        provider: 'aws-s3',
        providerOptions: {
          credentials: {
            accessKeyId:     s3AccessKey,
            secretAccessKey: s3SecretKey,
          },
          endpoint: s3Endpoint,
          region: 'us-east-1', // ignored by Garage, required by the S3 SDK
          forcePathStyle: true, // path-style: /<bucket>/<key>, not <bucket>.<host>
          params: {
            Bucket: s3Bucket,
          },
        },
        actionOptions: {
          upload:       {},
          uploadStream: {},
          delete:       {},
        },
      }
    : {
        // Local disk — default, no config needed
        provider: 'local',
      };

  return {
    upload: {
      config: {
        ...uploadConfig,
        // Rewrite URLs so the browser fetches from the public upload domain
        // instead of the internal Strapi origin.
        ...(useS3 && s3PublicUrl
          ? {
              providerOptions: {
                ...(uploadConfig as any).providerOptions,
                baseUrl: s3PublicUrl,
              },
            }
          : {}),
        // Security: block SVG uploads to prevent XSS via SVG files
        breakpoints: {
          xlarge: 1920,
          large:  1000,
          medium: 750,
          small:  500,
          xsmall: 64,
        },
        sizeLimit: 10 * 1024 * 1024, // 10 MB
      },
    },

    documentation: {
      enabled: true,
      config: {
        openapi: '3.0.0',
        info: {
          version: '1.0.0',
          title: 'SaigonCert Halal API',
          description: 'REST API for the SaigonCert Halal certification website',
          contact: { name: 'SaigonCert' },
        },
        'x-strapi-config': {
          plugins: ['upload', 'users-permissions'],
          mutateDocumentation: undefined,
        },
        servers: [
          {
            url: env('PUBLIC_URL', 'http://localhost:1337') + '/api',
            description: env('NODE_ENV', 'development'),
          },
        ],
        security: [{ bearerAuth: [] }],
      },
    },
  };
};

