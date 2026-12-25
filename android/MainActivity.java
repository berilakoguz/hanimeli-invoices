package tr.hanimeli.defter;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;

public class MainActivity extends Activity {
    private static final int CAMERA = 10, PICK = 11, EXPORT = 12, FOLDER = 13;
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private ValueCallback<Uri[]> fileResult;
    private String exportText;
    private volatile SharedFile pending;
    private InvoiceFolder folder;
    private final java.util.concurrent.ConcurrentHashMap<String,String> downloads = new java.util.concurrent.ConcurrentHashMap<>();

    private WebResourceResponse localPdf(String path) {
        try {
            byte[] data;
            boolean listing = path.equals("/invoice-folder/list");
            if (listing) data = folder.list();
            else if (path.startsWith("/invoice-folder/")) data = folder.file(path.substring("/invoice-folder/".length()));
            else {
                String address = downloads.remove(path);
                if (address == null) throw new IOException();
                data = PdfDownload.download(address);
            }
            return new WebResourceResponse(listing ? "application/json" : "application/pdf", listing ? "UTF-8" : null,
                200, "OK", Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(data));
        } catch (Exception ex) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static final class SharedFile {
        final String token = UUID.randomUUID().toString();
        final Uri uri;
        final String type;

        SharedFile(Uri uri, String type) {
            this.uri = uri;
            this.type = type;
        }
    }

    private void receiveDocument(Intent intent) {
        boolean share = Intent.ACTION_SEND.equals(intent.getAction());
        if (!share && !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Object shared = share ? intent.getParcelableExtra(Intent.EXTRA_STREAM) : intent.getData();
        Uri uri = shared instanceof Uri ? (Uri) shared : null;
        if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() == 1)
            uri = intent.getClipData().getItemAt(0).getUri();
        String type = intent.getType();
        if (uri == null || !"content".equals(uri.getScheme()) || PhotoProvider.URI.getAuthority().equals(uri.getAuthority())
                || type == null || !(type.equals("application/pdf") || type.startsWith("image/"))) {
            toast("Tek bir PDF veya fotoğraf paylaşın.");
            return;
        }
        if (pending != null) {
            toast("Önceki belge hâlâ açılıyor. Bu belgeyi biraz sonra tekrar paylaşın.");
            return;
        }
        pending = new SharedFile(uri, type.equals("application/pdf") ? type : "application/octet-stream");
        web.evaluateJavascript("window.dispatchEvent(new Event('hanimeli-share'))", null);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveDocument(intent);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        folder = new InvoiceFolder(this);
        int background = Color.rgb(246,247,245);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(background);
        web = new WebView(this);
        root.addView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Exporter(), "Hanimeli");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())
                        && path != null && path.startsWith("/") && !path.contains("..")) {
                    if ("GET".equals(request.getMethod()) && !request.isForMainFrame() &&
                            (path.startsWith("/invoice-folder/") || path.startsWith("/invoice-download/"))) return localPdf(path);
                    SharedFile file = pending;
                    if (file != null && path.equals("/incoming/" + file.token) && "GET".equals(request.getMethod())) {
                        try {
                            InputStream stream = getContentResolver().openInputStream(file.uri);
                            if (stream != null) {
                                return new WebResourceResponse(file.type, null, 200, "OK",
                                    Collections.singletonMap("Cache-Control", "no-store"), stream);
                            }
                        } catch (IOException | RuntimeException ignored) {}
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null,
                            new ByteArrayInputStream(new byte[0]));
                    }
                    try {
                        return new WebResourceResponse(mime(path), null, getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (fileResult != null) fileResult.onReceiveValue(null);
                fileResult = result;
                try {
                    if (params.isCaptureEnabled()) {
                        File capture = new File(getCacheDir(), "capture.jpg");
                        if (capture.exists()) capture.delete();
                        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                        intent.putExtra(MediaStore.EXTRA_OUTPUT, PhotoProvider.URI);
                        intent.setClipData(ClipData.newRawUri("capture", PhotoProvider.URI));
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        startActivityForResult(intent, CAMERA);
                    } else {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                        String accepts = String.join(",", params.getAcceptTypes());
                        if (accepts.contains("pdf")) intent.setType("application/pdf");
                        else intent.setType(accepts.contains("image") ? "image/*" : "*/*");
                        startActivityForResult(intent, PICK);
                    }
                } catch (RuntimeException ex) {
                    fileResult.onReceiveValue(null);
                    fileResult = null;
                    toast("Kamera veya dosya seçici açılamadı.");
                }
                return true;
            }
        });
        if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            receiveDocument(getIntent());
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String mime(String path) {
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }

    public class Exporter {
        @JavascriptInterface public String pdfFolder() { return folder.label(); }
        @JavascriptInterface public void choosePdfFolder() {
            runOnUiThread(() -> {
                try {
                    Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    startActivityForResult(pick, FOLDER);
                } catch (RuntimeException ex) { toast("Klasör seçilemedi. PDF dosyalarını tek tek ekleyebilirsin."); }
            });
        }
        @JavascriptInterface public void unlinkPdfFolder() {
            folder.unlink();
            runOnUiThread(() -> web.evaluateJavascript("window.dispatchEvent(new Event('hanimeli-folder'))", null));
        }
        @JavascriptInterface public String prepareInvoiceDownload(String url) {
            try { PdfDownload.check(url); } catch (IOException ex) { return ""; }
            downloads.clear();
            String token = UUID.randomUUID().toString();
            downloads.put("/invoice-download/" + token, url);
            return token;
        }
        @JavascriptInterface public String pendingDocument() {
            SharedFile file = pending;
            return file == null ? "" : file.token;
        }

        @JavascriptInterface public void finishDocument(String token) {
            runOnUiThread(() -> {
                if (pending != null && pending.token.equals(token)) pending = null;
            });
        }

        @JavascriptInterface public void save(String name, String text) {
            runOnUiThread(() -> {
                if (exportText != null) return;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(name.endsWith(".csv") ? "text/csv" : "application/json");
                intent.putExtra(Intent.EXTRA_TITLE, name);
                exportText = text;
                try {
                    startActivityForResult(intent, EXPORT);
                } catch (RuntimeException ex) {
                    exportText = null;
                    toast("Dosya kaydedilemedi.");
                }
            });
        }
    }

    @Override protected void onActivityResult(int request, int code, Intent result) {
        super.onActivityResult(request, code, result);
        Uri uri = code == RESULT_OK && result != null ? result.getData() : null;
        if (request == FOLDER) {
            if (uri != null) {
                try {
                    folder.bind(uri);
                    web.evaluateJavascript("window.dispatchEvent(new Event('hanimeli-folder'))", null);
                } catch (RuntimeException ex) { toast("Klasör izni alınamadı. Başka bir klasör seç."); }
            }
            return;
        }
        if (request == EXPORT) {
            String text = exportText;
            exportText = null;
            if (uri != null && text != null) {
                final Uri output = uri;
                new Thread(() -> {
                    try (Writer out = new OutputStreamWriter(getContentResolver().openOutputStream(output), StandardCharsets.UTF_8)) {
                        out.write(text);
                    } catch (Exception ex) {
                        toast("Dosya yazılamadı.");
                        return;
                    }
                    toast("Dosya kaydedildi.");
                }).start();
            }
        } else if (fileResult != null) {
            if (request == PICK && code == RESULT_OK && result != null && result.getClipData() != null) {
                ClipData data = result.getClipData();
                java.util.ArrayList<Uri> selected = new java.util.ArrayList<>();
                for (int i = 0; i < data.getItemCount(); i++) {
                    Uri doc = data.getItemAt(i).getUri();
                    if (doc != null && "content".equals(doc.getScheme())) selected.add(doc);
                }
                fileResult.onReceiveValue(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
                fileResult = null;
                return;
            }
            if (request == CAMERA) {
                revokeUriPermission(PhotoProvider.URI, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                uri = code == RESULT_OK && new File(getCacheDir(), "capture.jpg").length() > 0 ? PhotoProvider.URI : null;
            }
            if (uri != null && !"content".equals(uri.getScheme())) uri = null;
            fileResult.onReceiveValue(uri == null ? null : new Uri[]{uri});
            fileResult = null;
        }
    }

    private void toast(String text) {
        runOnUiThread(() -> Toast.makeText(this,text,Toast.LENGTH_SHORT).show());
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.backInApp && window.backInApp()", value -> {
            if (!"true".equals(value)) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
