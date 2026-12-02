import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isLibraryStyle, searchLibrary, type LibraryStyle } from './librarySearch.ts';

test('each style searches only its curated collections', async () => {
  const cases: [LibraryStyle, string, string][] = [
    ['Colourful Flat Product Illustrations', 'streamline-plump-color', 'mdi'],
    ['Filled / Solid', 'mdi', 'line-md'],
    ['Colourful Flat', 'flat-color-icons', 'simple-icons'],
    ['3D Illustrations', 'withicons-soft3d', 'mdi'],
    ['Animated', 'line-md', 'mdi'],
    ['Brand Logos', 'simple-icons', 'mdi'],
  ];
  for (const [style, allowed, disallowed] of cases) {
    let searchUrl: URL | undefined;
    const fetcher: typeof fetch = async input => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname === '/search') {
        searchUrl = url;
        return Response.json({ icons: [`${allowed}:home`, `${disallowed}:home`] });
      }
      return new Response('<svg><animate attributeName="opacity" dur="1s"/></svg>');
    };
    const results = await searchLibrary('home', style, fetcher);
    assert.equal(searchUrl?.searchParams.get('query'), 'home');
    assert.ok(searchUrl?.searchParams.get('prefixes')?.split(',').includes(allowed));
    assert.ok(!searchUrl?.searchParams.get('prefixes')?.split(',').includes(disallowed));
    assert.deepEqual(results.map(result => result.iconName), [`${allowed}:home`]);
    assert.equal(results[0].style, style);
  }
});

test('animated results exclude static SVGs and filled results exclude outlines', async () => {
  const animatedFetch: typeof fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === '/search') return Response.json({ icons: ['line-md:home', 'line-md:home-static'] });
    return new Response(url.pathname.endsWith('home.svg')
      ? '<svg><animateTransform attributeName="transform" dur="1s"/></svg>'
      : '<svg><path/></svg>');
  };
  assert.deepEqual((await searchLibrary('home', 'Animated', animatedFetch)).map(result => result.iconName), ['line-md:home']);

  const filledFetch: typeof fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === '/search') return Response.json({ icons: ['mdi:home', 'mdi:home-outline'] });
    return new Response('<svg><path/></svg>');
  };
  assert.deepEqual((await searchLibrary('home', 'Filled / Solid', filledFetch)).map(result => result.iconName), ['mdi:home']);
});

test('only exact keyword names are returned, never related or partial names', async () => {
  const requested: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    requested.push(url.pathname);
    if (url.pathname === '/search') {
      return Response.json({ icons: ['mdi:home', 'mdi:home-off', 'mdi:home-city', 'mdi:homework', 'mdi:car-home', 'mdi:house'] });
    }
    return new Response('<svg><path/></svg>');
  };
  assert.deepEqual((await searchLibrary(' Home ', 'Filled / Solid', fetcher)).map(result => result.iconName), ['mdi:home']);
  assert.deepEqual(requested, ['/search', '/mdi/home.svg']);
});

test('exact multiword names accept case and separator differences without substituting synonyms', async () => {
  const searches: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.pathname === '/search') {
      searches.push(url.searchParams.get('query') ?? '');
      return Response.json({ icons: ['mdi:mobile-phone', 'mdi:mobile-phone-off', 'mdi:phone'] });
    }
    return new Response('<svg><path/></svg>');
  };
  assert.deepEqual((await searchLibrary('Mobile Phone', 'Filled / Solid', fetcher)).map(result => result.iconName), ['mdi:mobile-phone']);
  assert.deepEqual((await searchLibrary('smartphone', 'Filled / Solid', fetcher)), []);
  assert.deepEqual(searches, ['mobile phone', 'smartphone']);
});

test('unavailable results and upstream errors remain distinct', async () => {
  const empty: typeof fetch = async () => Response.json({ icons: [] });
  assert.deepEqual(await searchLibrary('home', 'Brand Logos', empty), []);
  const failed: typeof fetch = async () => new Response('', { status: 503 });
  await assert.rejects(searchLibrary('home', 'Brand Logos', failed), /search failed \(503\)/);
});

test('rejects unknown styles', () => {
  assert.equal(isLibraryStyle('Brand Logos'), true);
  assert.equal(isLibraryStyle('toString'), false);
  assert.equal(isLibraryStyle('Unknown'), false);
});
