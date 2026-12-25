package tr.hanimeli.defter;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public class PhotoProvider extends ContentProvider {
    static final Uri URI = Uri.parse("content://tr.hanimeli.defter.camera/capture.jpg");
    private File photo;

    @Override public boolean onCreate() {
        photo = new File(getContext().getCacheDir(), "capture.jpg");
        return true;
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!URI.equals(uri)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(photo, ParcelFileDescriptor.parseMode(mode));
    }

    @Override public String getType(Uri uri) {return "image/jpeg";}

    @Override public Cursor query(Uri uri, String[] projection, String where, String[] args, String sort) {
        String[] columns = projection == null ?
            new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor result = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = result.newRow();
        for (String column : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add("capture.jpg");
            else if (OpenableColumns.SIZE.equals(column)) row.add(photo.length());
            else row.add(null);
        }
        return result;
    }

    @Override public Uri insert(Uri u, ContentValues v) {throw new UnsupportedOperationException();}
    @Override public int update(Uri u, ContentValues v, String w, String[] args) {throw new UnsupportedOperationException();}
    @Override public int delete(Uri u, String w, String[] args) {throw new UnsupportedOperationException();}
}
