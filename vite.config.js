export default {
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
