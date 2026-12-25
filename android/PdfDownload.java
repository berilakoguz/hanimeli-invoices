package tr.hanimeli.defter;

import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;

// No WebView navigation, cookies, JS, form submission, login or cross-site redirects.
final class PdfDownload {
    static final int LIMIT = 20 * 1024 * 1024;

    static URL check(String value) throws IOException {
        if (value == null || value.length() > 4096 || value.contains("\\")) throw new IOException();
        URI uri;
        try { uri = new URI(value); } catch (URISyntaxException ex) { throw new IOException(ex); }
        String host = uri.getHost();
        if (!"https".equals(uri.getScheme()) || host == null || uri.getRawUserInfo() != null ||
                (uri.getPort() != -1 && uri.getPort() != 443) || uri.getFragment() != null ||
                !host.matches("([a-z0-9-]+\\.)+[a-z]{2,63}") ||
                host.matches(".*\\.(local|localhost|internal|lan|home)")) throw new IOException();
        return uri.toURL();
    }

    static boolean isPublic(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) return false;
        byte[] b = address.getAddress();
        int a = b[0] & 255, second = b[1] & 255;
        if (b.length == 16) return (a & 0xe0) == 0x20;
        return a != 0 && a < 224 && !(a == 100 && second >= 64 && second <= 127)
                && !(a == 198 && (second == 18 || second == 19));
    }

    static byte[] read(InputStream input) throws IOException {
        byte[] buffer = new byte[16384];
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (bytes.size() + count > LIMIT) throw new IOException();
            bytes.write(buffer, 0, count);
        }
        return bytes.toByteArray();
    }

    static byte[] download(String address) throws IOException {
        URL target = check(address);
        for (int hop = 0; hop <= 2; hop++) {
            for (InetAddress resolved : InetAddress.getAllByName(target.getHost()))
                if (!isPublic(resolved)) throw new IOException();
            HttpsURLConnection connection = (HttpsURLConnection) target.openConnection(Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(12000);
            connection.setRequestProperty("Accept", "application/pdf, application/octet-stream");
            connection.setRequestProperty("Accept-Encoding", "identity");
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException();
                    URL redirected = check(new URL(target, location).toExternalForm());
                    if (!target.getHost().equals(redirected.getHost())) throw new IOException();
                    target = redirected;
                    continue;
                }
                String type = connection.getContentType();
                if (status != 200 || connection.getContentLengthLong() > LIMIT ||
                        (type != null && type.toLowerCase(java.util.Locale.ROOT).contains("html"))) throw new IOException();
                try (InputStream in = connection.getInputStream()) {
                    byte[] body = read(in);
                    String header = new String(body, 0, Math.min(2048, body.length), java.nio.charset.StandardCharsets.ISO_8859_1);
                    boolean wrapped = header.startsWith("--") && header.toLowerCase(java.util.Locale.ROOT).contains("content-type: application/pdf") && header.contains("%PDF-");
                    if (!wrapped && !header.trim().startsWith("%PDF-")) throw new IOException();
                    return body;
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException();
    }
}
