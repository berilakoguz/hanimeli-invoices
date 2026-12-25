package tr.hanimeli.defter;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// Only expose PDF children of the exact Android tree the user selected.
final class InvoiceFolder {
    private final ContentResolver resolver;
    private final SharedPreferences prefs;
    private volatile Map<String, Uri> files = Collections.emptyMap();

    InvoiceFolder(Context context) {
        resolver = context.getContentResolver();
        prefs = context.getSharedPreferences("invoice-folder", Context.MODE_PRIVATE);
    }

    String label() {
        return prefs.getString("label", "");
    }

    void bind(Uri tree) {
        if (tree == null || !"content".equals(tree.getScheme()) || !DocumentsContract.isTreeUri(tree))
            throw new IllegalArgumentException();
        String id = DocumentsContract.getTreeDocumentId(tree);
        String name = id.substring(Math.max(id.lastIndexOf('/'), id.lastIndexOf(':')) + 1);
        resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        String old = prefs.getString("tree", "");
        if (!old.equals(tree.toString())) unlink();
        prefs.edit().putString("tree", tree.toString()).putString("label", name.isEmpty() ? "PDF" : name).apply();
    }

    void unlink() {
        String old = prefs.getString("tree", "");
        prefs.edit().clear().apply();
        files = Collections.emptyMap();
        if (!old.isEmpty()) {
            try { resolver.releasePersistableUriPermission(Uri.parse(old), Intent.FLAG_GRANT_READ_URI_PERMISSION); }
            catch (RuntimeException ignored) { }
        }
    }

    byte[] list() throws IOException, JSONException {
        String stored = prefs.getString("tree", "");
        if (stored.isEmpty()) throw new IOException();
        Uri tree = Uri.parse(stored);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME,
                Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED};
        Map<String, Uri> snapshot = new HashMap<>();
        JSONArray entries = new JSONArray();
        try (Cursor c = resolver.query(children, columns, null, null, null)) {
            if (c == null) throw new IOException();
            while (c.moveToNext()) {
                String name = c.getString(1);
                if (name == null || Document.MIME_TYPE_DIR.equals(c.getString(2)) ||
                        (!name.toLowerCase(Locale.ROOT).endsWith(".pdf") && !"application/pdf".equals(c.getString(2)))) continue;
                Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                long size = c.getLong(3), modified = c.getLong(4);
                String key = doc + "|" + size + "|" + modified;
                String token = UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString();
                snapshot.put(token, doc);
                entries.put(new JSONObject().put("name", name).put("token", token).put("size", size).put("modified", modified));
            }
        }
        if (!stored.equals(prefs.getString("tree", ""))) throw new IOException();
        files = snapshot;
        return entries.toString().getBytes(StandardCharsets.UTF_8);
    }

    byte[] file(String token) throws IOException {
        Uri doc = files.get(token);
        if (doc == null || label().isEmpty()) throw new IOException();
        try (InputStream in = resolver.openInputStream(doc)) {
            if (in == null) throw new IOException();
            return PdfDownload.read(in);
        }
    }
}
