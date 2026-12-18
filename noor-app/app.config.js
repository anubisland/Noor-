// Lets the web build's base path be overridden at build time while app.json
// keeps the GitHub Pages default ("/Noor-"). BASE_PATH=/ builds for a root domain.
module.exports = ({ config }) => {
  const envBase = process.env.BASE_PATH;
  if (envBase === undefined) return config;
  const baseUrl = envBase.replace(/\/+$/, '');
  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
