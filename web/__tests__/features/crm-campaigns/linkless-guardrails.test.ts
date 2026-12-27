import {
  checkLinklessGuardrails,
  renderLinklessHtml,
} from '@/features/crm-campaigns/services/linkless-guardrails'

describe('checkLinklessGuardrails', () => {
  it('passes clean 1:1 linkless outreach', () => {
    const res = checkLinklessGuardrails({
      recipientEmail: 'nlnet@nlnet.nl',
      subject: 'Open-source community platform for civic groups',
      body: 'Hello team,\n\nWould love to share Ring Platform with you.\n\nBest,\nRay',
      linklessHtml: true,
    })
    expect(res.ok).toBe(true)
    expect(res.errors).toHaveLength(0)
    expect(res.warnings).toHaveLength(0)
  })

  it('flags http/https URLs, www, html links, Bio:, em/en dashes, and multiple recipients', () => {
    const res = checkLinklessGuardrails({
      recipientEmail: 'a@example.org, b@example.org',
      subject: 'Hello — check https://ring-platform.org',
      body: 'Visit www.example.org or <a href="x">click</a>\nBio: Founder',
      linklessHtml: true,
    })
    expect(res.ok).toBe(false)
    expect(res.errors.map((e) => e.code)).toContain('multiple_recipients')
    const warnCodes = res.warnings.map((w) => w.code)
    expect(warnCodes).toEqual(
      expect.arrayContaining([
        'contains_url',
        'contains_www',
        'contains_html_link',
        'contains_bio_line',
        'contains_em_en_dash',
      ])
    )
  })

  it('escapes HTML entities in renderLinklessHtml', () => {
    const html = renderLinklessHtml('Hi <team> & friends\nLine 2\n\nPara 2')
    expect(html).toBe('<p>Hi &lt;team&gt; &amp; friends<br />Line 2</p>\n<p>Para 2</p>')
  })
})
