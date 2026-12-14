module.exports = {
  '/api': {
    target: 'http://localhost:5018',
    secure: false,
    changeOrigin: false
  },
  '/signin-lifeos': {
    target: 'http://localhost:5018',
    secure: false,
    changeOrigin: false
  },
  '/hubs': {
    target: 'http://localhost:5018',
    secure: false,
    changeOrigin: false,
    ws: true
  }
};
