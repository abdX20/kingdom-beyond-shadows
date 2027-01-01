export default {
  // Relative base so JS, CSS, PBR textures and public/models load under any
  // https://<user>.github.io/<repo>/ subpath on GitHub Pages.
  base: './',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-vendor', test: /[\\/]node_modules[\\/]three[\\/]/ }
          ]
        }
      }
    }
  }
};
