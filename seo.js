// TPT Decentralized Social Network - SEO Optimization System

const fs = require('fs');
const path = require('path');
const { cacheManager } = require('./cache');

class SEOOptimizer {
  constructor() {
    this.templates = new Map();
    this.metaTags = new Map();
    this.sitemapUrls = new Set();
    this.robotsTxt = this.generateRobotsTxt();
  }

  // Load EJS templates
  loadTemplate(name, filePath) {
    try {
      const template = fs.readFileSync(filePath, 'utf8');
      this.templates.set(name, template);
      console.log(`SEO template loaded: ${name}`);
    } catch (err) {
      console.error(`Failed to load SEO template ${name}:`, err);
    }
  }

  // Render page with SEO optimization
  async renderPage(templateName, data = {}, options = {}) {
    const template = this.templates.get(templateName);
    if (!template) {
      throw new Error(`Template ${templateName} not found`);
    }

    // Generate SEO metadata
    const seoData = this.generateSEOMetadata(data, options);

    // Combine template data with SEO data
    const renderData = {
      ...data,
      seo: seoData,
      canonical: this.generateCanonicalUrl(data),
      structuredData: this.generateStructuredData(data),
      openGraph: this.generateOpenGraph(data),
      twitterCard: this.generateTwitterCard(data)
    };

    // Simple EJS-like rendering (basic implementation)
    let rendered = template;
    for (const [key, value] of Object.entries(renderData)) {
      const regex = new RegExp(`<%\\s*${key}\\s*%>`, 'g');
      rendered = rendered.replace(regex, this.escapeHtml(value));
    }

    // Cache rendered page
    const cacheKey = `seo:${templateName}:${JSON.stringify(data)}`;
    cacheManager.contentCache.setContent(cacheKey, rendered, 'text/html');

    return rendered;
  }

  // Generate comprehensive SEO metadata
  generateSEOMetadata(data, options) {
    const baseMeta = {
      title: data.title || 'TPT Decentralized Social Network',
      description: data.description || 'A privacy-focused decentralized social networking platform',
      keywords: data.keywords || 'decentralized,social network,privacy,blockchain,web3',
      author: data.author || 'TPT Social',
      robots: options.noindex ? 'noindex,nofollow' : 'index,follow',
      language: data.language || 'en',
      type: data.type || 'website'
    };

    // Page-specific metadata
    if (data.pageType === 'profile') {
      baseMeta.title = `${data.username} - TPT Social`;
      baseMeta.description = data.bio || `View ${data.username}'s profile on TPT Social`;
      baseMeta.type = 'profile';
    } else if (data.pageType === 'post') {
      baseMeta.title = data.postTitle || 'Post on TPT Social';
      baseMeta.description = this.truncateText(data.postContent, 160);
      baseMeta.type = 'article';
    } else if (data.pageType === 'community') {
      baseMeta.title = `${data.communityName} - TPT Social`;
      baseMeta.description = data.communityDescription || `Join ${data.communityName} community`;
      baseMeta.type = 'website';
    }

    return baseMeta;
  }

  // Generate canonical URL
  generateCanonicalUrl(data) {
    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    let canonicalPath = '/';

    if (data.pageType === 'profile' && data.username) {
      canonicalPath = `/profile/${data.username}`;
    } else if (data.pageType === 'post' && data.postId) {
      canonicalPath = `/post/${data.postId}`;
    } else if (data.pageType === 'community' && data.communityId) {
      canonicalPath = `/community/${data.communityId}`;
    }

    return `${baseUrl}${canonicalPath}`;
  }

  // Generate structured data (JSON-LD)
  generateStructuredData(data) {
    const baseData = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'TPT Decentralized Social Network',
      url: process.env.FRONTEND_URL || 'http://localhost:3000',
      description: 'A privacy-focused decentralized social networking platform'
    };

    if (data.pageType === 'profile') {
      return {
        ...baseData,
        '@type': 'ProfilePage',
        mainEntity: {
          '@type': 'Person',
          name: data.username,
          description: data.bio,
          image: data.avatar
        }
      };
    } else if (data.pageType === 'post') {
      return {
        ...baseData,
        '@type': 'Article',
        headline: data.postTitle,
        description: this.truncateText(data.postContent, 160),
        author: {
          '@type': 'Person',
          name: data.authorName
        },
        datePublished: data.createdAt,
        image: data.postImage
      };
    } else if (data.pageType === 'community') {
      return {
        ...baseData,
        '@type': 'WebPage',
        about: {
          '@type': 'Organization',
          name: data.communityName,
          description: data.communityDescription
        }
      };
    }

    return baseData;
  }

  // Generate Open Graph metadata
  generateOpenGraph(data) {
    const baseOG = {
      'og:title': data.title || 'TPT Decentralized Social Network',
      'og:description': data.description || 'A privacy-focused decentralized social networking platform',
      'og:url': this.generateCanonicalUrl(data),
      'og:site_name': 'TPT Social',
      'og:type': data.type || 'website',
      'og:image': data.image || '/static/images/og-default.png',
      'og:image:width': '1200',
      'og:image:height': '630'
    };

    if (data.pageType === 'profile') {
      baseOG['og:type'] = 'profile';
      baseOG['og:title'] = `${data.username} on TPT Social`;
      baseOG['og:image'] = data.avatar || baseOG['og:image'];
    }

    return baseOG;
  }

  // Generate Twitter Card metadata
  generateTwitterCard(data) {
    return {
      'twitter:card': 'summary_large_image',
      'twitter:site': '@TPTSocial',
      'twitter:title': data.title || 'TPT Decentralized Social Network',
      'twitter:description': data.description || 'A privacy-focused decentralized social networking platform',
      'twitter:image': data.image || '/static/images/twitter-card.png'
    };
  }

  // Generate robots.txt
  generateRobotsTxt() {
    return `User-agent: *
Allow: /

# Block admin areas
Disallow: /admin/
Disallow: /api/admin/

# Block private content
Disallow: /api/
Disallow: /dashboard

# Allow sitemap
Allow: /sitemap.xml

# Crawl delay
Crawl-delay: 1

Sitemap: ${process.env.FRONTEND_URL || 'http://localhost:3000'}/sitemap.xml`;
  }

  // Generate sitemap
  async generateSitemap() {
    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    let sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n';
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

    // Add main pages
    const mainPages = [
      { url: '/', priority: '1.0', changefreq: 'daily' },
      { url: '/about', priority: '0.8', changefreq: 'weekly' },
      { url: '/pricing', priority: '0.9', changefreq: 'weekly' },
      { url: '/privacy', priority: '0.7', changefreq: 'monthly' },
      { url: '/terms', priority: '0.7', changefreq: 'monthly' }
    ];

    mainPages.forEach(page => {
      sitemap += '  <url>\n';
      sitemap += `    <loc>${baseUrl}${page.url}</loc>\n`;
      sitemap += `    <priority>${page.priority}</priority>\n`;
      sitemap += `    <changefreq>${page.changefreq}</changefreq>\n`;
      sitemap += '  </url>\n';
    });

    // Add dynamic content (users, posts, communities)
    // This would be populated from database in production
    const dynamicPages = [
      // Example entries - in production, fetch from database
    ];

    dynamicPages.forEach(page => {
      sitemap += '  <url>\n';
      sitemap += `    <loc>${baseUrl}${page.url}</loc>\n`;
      sitemap += `    <priority>${page.priority}</priority>\n`;
      sitemap += `    <changefreq>${page.changefreq}</changefreq>\n`;
      sitemap += `    <lastmod>${page.lastmod}</lastmod>\n`;
      sitemap += '  </url>\n';
    });

    sitemap += '</urlset>';

    // Cache sitemap
    cacheManager.contentCache.setContent('sitemap.xml', sitemap, 'application/xml');

    return sitemap;
  }

  // Utility functions
  truncateText(text, maxLength) {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }

  escapeHtml(text) {
    if (typeof text !== 'string') return text;
    return text
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"')
      .replace(/'/g, '&#39;');
  }

  // SEO analysis
  analyzeSEO(content) {
    const analysis = {
      score: 0,
      issues: [],
      suggestions: []
    };

    // Title analysis
    if (!content.title || content.title.length < 30) {
      analysis.issues.push('Title is too short (should be 30-60 characters)');
      analysis.suggestions.push('Expand title to include more descriptive keywords');
    } else if (content.title.length > 60) {
      analysis.issues.push('Title is too long (should be under 60 characters)');
      analysis.suggestions.push('Shorten title while keeping key information');
    }

    // Description analysis
    if (!content.description || content.description.length < 120) {
      analysis.issues.push('Meta description is too short (should be 120-160 characters)');
      analysis.suggestions.push('Write a more detailed description of the page content');
    } else if (content.description.length > 160) {
      analysis.issues.push('Meta description is too long (should be under 160 characters)');
      analysis.suggestions.push('Condense description to fit within limits');
    }

    // Heading structure
    if (!content.h1 || content.h1.length === 0) {
      analysis.issues.push('Missing H1 heading');
      analysis.suggestions.push('Add a main H1 heading to the page');
    }

    // Keyword analysis
    if (!content.keywords || content.keywords.length === 0) {
      analysis.issues.push('No keywords specified');
      analysis.suggestions.push('Add relevant keywords for better search visibility');
    }

    // Image optimization
    if (!content.images || content.images.length === 0) {
      analysis.suggestions.push('Consider adding images with alt text for better engagement');
    }

    // Calculate score
    const maxScore = 100;
    const deductionPerIssue = 10;
    analysis.score = Math.max(0, maxScore - (analysis.issues.length * deductionPerIssue));

    return analysis;
  }

  // Performance optimization
  optimizeForPerformance(html) {
    let optimized = html;

    // Minify HTML (basic)
    optimized = optimized.replace(/\s+/g, ' ').trim();

    // Remove comments
    optimized = optimized.replace(/<!--[\s\S]*?-->/g, '');

    // Optimize meta tags order
    // (Meta tags should be in optimal order for performance)

    return optimized;
  }

  // Generate SEO report
  async generateSEOReport(url) {
    // This would analyze a live page in production
    const report = {
      url: url,
      timestamp: new Date().toISOString(),
      scores: {
        overall: 0,
        technical: 0,
        content: 0,
        performance: 0
      },
      issues: [],
      recommendations: []
    };

    // Mock analysis - in production, this would crawl the actual page
    report.scores.overall = 85;
    report.scores.technical = 90;
    report.scores.content = 80;
    report.scores.performance = 85;

    report.recommendations = [
      'Add more descriptive meta descriptions',
      'Optimize images for faster loading',
      'Improve internal linking structure',
      'Add schema markup for better rich snippets'
    ];

    return report;
  }
}

module.exports = SEOOptimizer;
