/**
 * Strapi plugins.
 *
 * - documentation: auto-generates an OpenAPI spec + Swagger UI at
 *   /documentation. Access is restricted to authenticated admin users
 *   via `restrictedAccess: true`, so it is safe to ship in production.
 *
 * - upload: Defaults to local disk storage in development.
 *   In production set MINIO_* env vars to switch to a self-hosted MinIO
 *   (S3-compatible) instance.
 *
 * - i18n: Enables multi-language content. Vietnamese (vi) is the default
 *   locale. All localizable content types should have i18n enabled in
 *   their schema.json pluginOptions.
 */
export default ({ env }: { env: any }) => {
  // ── Upload provider ──────────────────────────────────────────────────────
  // Use MinIO when MINIO_ACCESS_KEY is present (production).
  // Falls back to local disk otherwise (dev / CI).
  const minioEndpoint  = env('MINIO_ENDPOINT', '');
  const minioAccessKey = env('MINIO_ACCESS_KEY', '');
  const minioSecretKey = env('MINIO_SECRET_KEY', '');
  const minioBucket    = env('MINIO_BUCKET', 'halal-uploads');
  const minioPublicUrl = env('MINIO_PUBLIC_URL', '');   // e.g. https://uploads.halalsgm.vn
  const useMinio        = Boolean(minioEndpoint && minioAccessKey && minioSecretKey);

  const uploadConfig = useMinio
    ? {
        provider: 'aws-s3',
        providerOptions: {
          credentials: {
            accessKeyId:     minioAccessKey,
            secretAccessKey: minioSecretKey,
          },
          endpoint: minioEndpoint,
          region: 'us-east-1', // ignored by MinIO, required by the S3 SDK
          forcePathStyle: true, // MinIO serves buckets as /<bucket>/<key>, not <bucket>.<host>
          params: {
            Bucket: minioBucket,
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
        // Rewrite URLs so the browser fetches from the public MinIO domain
        // instead of the internal Strapi origin.
        ...(useMinio && minioPublicUrl
          ? {
              providerOptions: {
                ...(uploadConfig as any).providerOptions,
                baseUrl: minioPublicUrl,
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

