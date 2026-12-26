# GitHub Pages behind the AERFEC reverse proxy

The production artifact is `dist/`: HTML, JavaScript, CSS, font, logo and favicon. All calculations and bundled data run in the browser. Hash navigation (`#envelope`, `#icing`, `#calculator`, `#propulsion`, `#performance`, `#aerodynamics`, `#mission`, `#loading`, `#data`) needs no server-side route fallback.

The default Vite asset base is `./`. This makes the **same build** usable at both locations:

- Public: `https://aerfec.strommen.ch/`
- Origin: `https://cpstrommen.github.io/performance-calculator/`

Relative asset paths follow the directory that served `index.html`, including imported fonts, the logo, favicon, Datasets chunk and planning workers. After an asset-path change, open Datasets and run both Cruise Optimization and Payload–Range. They load JavaScript on demand and must receive JavaScript responses from the same origin. A restrictive Content Security Policy must permit these same-origin workers. Keep the trailing slash on the project URL. `APP_BASE=/specific-prefix/` remains available for a deliberately fixed-prefix build, but is unnecessary for this architecture. See [Vite's relative-base support](https://vite.dev/guide/build.html#relative-base).

## Automatic Publication

The entry point is [CI and Pages](../.github/workflows/pages.yml). A push to any branch, a pull request or a manual run starts the [reusable verification workflow](../.github/workflows/checks.yml). Only a successful push or manual run on `main` uploads and deploys a Pages artifact. Local commits are invisible to GitHub until pushed. Branch pushes and pull requests run the checks with read-only repository permissions. A newer run for the same ref supersedes one still in progress.

1. In repository **Settings → Pages**, choose **GitHub Actions** as the publishing source. Check that the `github-pages` environment permits deployment from `main`. Environment approvals, if configured, still apply.
2. The verification job installs Node 24, Python 3.12 and locked npm dependencies on Ubuntu. It checks formatting, rebuilds the catalog, runs numerical tests and verifies the full descent report. It then type-checks and builds the production site.
3. Playwright uses a strict static server and desktop and mobile Chromium profiles. It runs the complete suite at the root and selected asset, navigation, Datasets, cruise optimization, payload, flap, numeric input and saved-trip tests under `/performance-calculator/`. The public-file check inspects both the output tree and tracked paths before artifact upload.
4. On eligible runs the workflow uploads only `dist/`. The dependent deploy job receives Pages write and OIDC token permissions. It publishes that same artifact with the official GitHub Pages action. A failed verification leaves the last deployed artifact in place.
5. Review the [workflow runs](https://github.com/cpstrommen/performance-calculator/actions/workflows/pages.yml) and the [Pages deployments](https://github.com/cpstrommen/performance-calculator/deployments/github-pages). The README badges reflect the main-branch workflow result and the most recent deployment status. The two can differ when verification fails before deployment.

To publish a corrected change, push it to `main`. To retry the current revision after a transient runner problem, choose **Run workflow** on `main`. For a rollback, revert the affected change through the normal branch process. The reversal runs the same checks.

The repository contains no Pages `CNAME`: the public domain terminates at your proxy, while GitHub serves its normal `github.io` origin. A Pages custom-domain redirect to the proxy domain could otherwise create a loop. The canonical HTML URL remains `https://aerfec.strommen.ch/`.

GitHub's requirements for Pages artifacts, job dependencies, permissions and the `github-pages` environment are described in [Using custom workflows with GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Reverse proxy example

This example maps the public root into the repository directory at GitHub. The host and upstream server name refer to the origin. Adjust the CA path for the proxy host.

```nginx
location / {
    proxy_pass https://cpstrommen.github.io/performance-calculator/;
    proxy_set_header Host cpstrommen.github.io;
    proxy_ssl_server_name on;
    proxy_ssl_name cpstrommen.github.io;
    proxy_ssl_verify on;
    # Use the trusted CA bundle path appropriate to your proxy host.
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
}
```

The trailing slash on `proxy_pass` replaces the public `/` prefix with `/performance-calculator/`, so `/assets/file.js` reaches `/performance-calculator/assets/file.js`. Use the GitHub hostname for upstream Host and TLS SNI. An equivalent rule can be used in your existing proxy product. No response-body rewriting or application server is needed.

Ensure HTTP redirects to the public HTTPS hostname and that root requests reach the slash-terminated origin directory. Cache hashed `/assets/` files aggressively if desired; let `index.html` revalidate so it picks up new asset hashes. Scenario storage is origin-scoped: direct GitHub Pages and public-domain visits have separate local saved inputs; JSON export/import transfers them.

## Local Verification

Use the [release checklist](DEPLOYMENT_REVIEW.md) to reproduce the pipeline. When checking routing after publication, inspect the project URL first. Its HTML, generated script, CSS, favicon and logo should return successful responses with the correct content types. Then test the same assets through the custom domain and refresh a hash route. A successful HTML response with a missing hashed bundle usually points to a stale HTML cache or a missing project-directory prefix.

A local build cannot check account permissions, the proxy configuration, DNS propagation or public TLS. Keep private research and the draft paper outside `public/`. The artifact guard rejects unexpected output paths, PDFs and symbolic links. The local Vite server also denies access to draft paper files, their build tools, planning notes and private references. Only files in the production artifact belong on the origin.
