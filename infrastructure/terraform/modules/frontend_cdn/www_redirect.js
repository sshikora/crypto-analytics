function handler(event) {
  var request = event.request;
  var host = request.headers.host.value;

  if (host.indexOf('www.') === 0) {
    var params = [];
    Object.keys(request.querystring).forEach(function (key) {
      var param = request.querystring[key];
      var values = param.multiValue ? param.multiValue : [param];
      values.forEach(function (v) {
        params.push(v.value === '' ? key : key + '=' + v.value);
      });
    });

    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        location: {
          value: 'https://' + host.slice(4) + request.uri + (params.length ? '?' + params.join('&') : ''),
        },
      },
    };
  }

  // Prerendered pages are stored as <route>.html, so a path without a file extension asks for that file. Routes that
  // aren't prerendered have no such object, and S3's 403 falls back to index.html as before.
  var uri = request.uri;
  if (uri !== '/' && uri.indexOf('.', uri.lastIndexOf('/')) === -1) {
    request.uri = (uri.charAt(uri.length - 1) === '/' ? uri.slice(0, -1) : uri) + '.html';
  }
  return request;
}
