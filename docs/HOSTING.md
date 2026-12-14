# GitHub Pages behind the AERFEC reverse proxy

The production artifact is `dist/`: HTML, JavaScript, CSS, font, logo and favicon. All calculations and bundled data run in the browser. Hash navigation (`#performance`, `#mission`, `#loading`, `#data`) needs no server-side route fallback.

The default Vite asset base is `./`. This makes the **same build** usable at both locations:

- Public: `https://aerfec.strommen.ch/`
- Origin: `https://ACCOUNT.github.io/REPOSITORY/`

Relative asset paths follow the directory that served `index.html`, including imported fonts and the logo/favicon. Keep the trailing slash on the project URL. `APP_BASE=/specific-prefix/` remains available for a deliberately fixed-prefix build, but is unnecessary for this architecture. See [Vite's relative-base support](https://vite.dev/guide/build.html#relative-base).

## Publication when ready

1. Push this repository to the intended GitHub repository.
2. In Settings → Pages, select **GitHub Actions** as the publishing source.
3. Run **Publish GitHub Pages** from Actions. The workflow calls the same verification workflow used for pushes and pull requests (Node 24, Python 3.12, clean install, format/data checks, numerical tests, build, desktop/mobile browser tests, and project-prefix checks), then publishes `dist/` using the official Pages actions. It runs only on manual dispatch.
4. Confirm the project origin URL, then point the reverse proxy to that URL's **project directory**.

The repository contains no Pages `CNAME`: the public domain terminates at your proxy, while GitHub serves its normal `github.io` origin. A Pages custom-domain redirect to the proxy domain could otherwise create a loop. The canonical HTML URL remains `https://aerfec.strommen.ch/`.

GitHub's requirements for Pages artifacts, job dependencies, permissions and the `github-pages` environment are described in [Using custom workflows with GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Reverse proxy example

Replace `ACCOUNT` and `REPOSITORY` with the actual origin values. This is an illustrative nginx location inside your existing TLS virtual host; it has not been installed or applied.

```nginx
location / {
    proxy_pass https://ACCOUNT.github.io/REPOSITORY/;
    proxy_set_header Host ACCOUNT.github.io;
    proxy_ssl_server_name on;
    proxy_ssl_name ACCOUNT.github.io;
    proxy_ssl_verify on;
    # Use the trusted CA bundle path appropriate to your proxy host.
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
}
```

The trailing slash on `proxy_pass` replaces the public `/` prefix with `/REPOSITORY/`, so `/assets/file.js` reaches `/REPOSITORY/assets/file.js`. Use the GitHub hostname for upstream Host and TLS SNI. An equivalent rule can be used in your existing proxy product. No response-body rewriting or application server is needed.

Ensure HTTP redirects to the public HTTPS hostname and that root requests reach the slash-terminated origin directory. Cache hashed `/assets/` files aggressively if desired; let `index.html` revalidate so it picks up new asset hashes. Scenario storage is origin-scoped: direct GitHub Pages and public-domain visits have separate local saved inputs; JSON export/import transfers them.

## Local verification

```sh
npm run build
npm run test:e2e
STATIC_MOUNT_PATH=/performance-calculator/ npm run test:e2e -- --grep 'identity|static hosting'
```

These tests serve the same `dist/` through a strict static server, first at `/`, then at a project prefix, without SPA fallback. They check assets, fonts, hash refresh and browser calculations. They do not exercise your actual proxy, DNS, TLS or GitHub account settings. Publication and infrastructure changes remain separate from preparing this repository.


The draft paper and development/research scripts are outside `public/` and are not copied to the Pages artifact. Publish the paper separately after owner review. [Current deployment review](DEPLOYMENT_REVIEW.md).
