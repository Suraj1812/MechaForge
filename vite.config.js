import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'mechaforge-social-metadata',
      transformIndexHtml() {
        const productionDomain = process.env.VITE_VERCEL_PROJECT_PRODUCTION_URL
          || process.env.VERCEL_PROJECT_PRODUCTION_URL;
        const siteOrigin = productionDomain ? `https://${productionDomain}` : '';
        const imageUrl = `${siteOrigin}/mechaforge-social.jpg`;
        const imageAlt = 'An exploded view of a red heavy-duty truck beside the words MechaForge and Scroll to assemble.';

        const tags = [];
        if (siteOrigin) {
          const pageUrl = `${siteOrigin}/`;
          tags.push(
            { tag: 'link', attrs: { rel: 'canonical', href: pageUrl } },
            { tag: 'meta', attrs: { property: 'og:url', content: pageUrl } },
          );
        }

        tags.push(
          { tag: 'meta', attrs: { property: 'og:image', content: imageUrl } },
          { tag: 'meta', attrs: { property: 'og:image:type', content: 'image/jpeg' } },
          { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
          { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
          { tag: 'meta', attrs: { property: 'og:image:alt', content: imageAlt } },
          { tag: 'meta', attrs: { name: 'twitter:image', content: imageUrl } },
          { tag: 'meta', attrs: { name: 'twitter:image:alt', content: imageAlt } },
        );
        return tags.map((tag) => ({ ...tag, injectTo: 'head' }));
      },
    },
  ],
});
