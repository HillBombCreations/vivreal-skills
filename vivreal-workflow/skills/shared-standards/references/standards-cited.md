# Industry standards we follow

The list behind `shared-standards` "Industry standards we follow" (moved here verbatim in the release
D skills update).

When justifying technical decisions, reference these public standards. The reviewer will demand evidence-based justification, and "industry best practice" without a citation does not count.

**Security**
- OWASP Top 10 (2021): https://owasp.org/Top10/
- OWASP ASVS (Application Security Verification Standard): https://owasp.org/www-project-application-security-verification-standard/
- OWASP API Security Top 10: https://owasp.org/API-Security/

**AWS**
- AWS Well-Architected Framework, Security, Reliability, Performance, Cost, Operational Excellence, Sustainability pillars
- AWS Lambda best practices: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
- API Gateway WebSocket: https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api.html
- Cognito best practices: https://docs.aws.amazon.com/cognito/latest/developerguide/security-best-practices.html
- Use the AWS docs MCP server (`mcp__awslabs_aws-documentation-mcp-server__*`, project-scoped: it exists only where the session's project `.mcp.json` declares it, as the portal and VR-MCP-Server do) to fetch up-to-date docs

**Web platform**
- MDN Web Docs (https://developer.mozilla.org), authoritative source for web platform APIs
- Web.dev (https://web.dev), Google's perf, PWA, a11y, security guides
- WCAG 2.2 AA, accessibility standard for all UI work
- Web Content Accessibility Guidelines: https://www.w3.org/WAI/standards-guidelines/wcag/

**Frameworks**
- Next.js 16 docs: https://nextjs.org/docs (use Context7 MCP for current version-specific patterns)
- React 19 docs: https://react.dev (Server Components, hooks, Suspense patterns)
- TypeScript handbook: https://www.typescriptlang.org/docs/

**Code review and engineering**
- Google Engineering Practices: https://google.github.io/eng-practices/ (code review standards, CL author guide, reviewer guide)
- Google Testing Blog: https://testing.googleblog.com/

**Performance and reliability**
- Core Web Vitals: https://web.dev/vitals/
- Next.js performance docs: https://nextjs.org/docs/app/building-your-application/optimizing
- Big-O complexity must be considered for any user-input-driven loop or sort

**MongoDB**
- MongoDB docs: https://www.mongodb.com/docs/
- Mongoose docs: https://mongoosejs.com/docs/

**OAuth and identity**
- OAuth 2.0 RFC 6749 + 6750
- OAuth 2.1 draft (recommended baseline for new flows)
- Each provider's OAuth docs (Meta, X, LinkedIn, TikTok, Mailchimp, Shopify), use Context7 MCP

When making a non-trivial decision, the architect/coder MUST cite the relevant standard. The reviewer MUST verify citations exist for non-obvious choices.
