// Relative base so the build works from any path on VK hosting.
export default { base: './', server: { port: 5180, proxy: { '/api': 'http://localhost:5181' } } };
