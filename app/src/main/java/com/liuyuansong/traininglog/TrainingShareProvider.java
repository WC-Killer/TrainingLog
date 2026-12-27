package com.liuyuansong.traininglog;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

public final class TrainingShareProvider extends ContentProvider {
    private static final String MIME = "image/jpeg";
    private static final String DISPLAY_NAME = "Training-Diary.jpg";
    private static final String SUFFIX = ".share";
    private static final Pattern FILE_NAME = Pattern.compile("training-[a-f0-9]{32}\\.jpg");
    private static final int MAX_BYTES = 3 * 1024 * 1024;
    private static final long RETENTION_MS = 24L * 60 * 60 * 1000;

    static Intent createImageIntent(Context context, String encoded) throws IOException {
        if (encoded == null || encoded.isEmpty() || encoded.length() > 4 * ((MAX_BYTES + 2) / 3)) {
            throw new IOException("Invalid share image size");
        }
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bytes.length > MAX_BYTES || !MIME.equals(bounds.outMimeType)
                || bounds.outWidth < 1 || bounds.outWidth > 1080
                || bounds.outHeight < 1 || bounds.outHeight > 4096) {
            throw new IOException("Invalid share image");
        }

        File folder = folder(context);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Share cache unavailable");
        File[] cached = folder.listFiles();
        if (cached != null) {
            long expired = System.currentTimeMillis() - RETENTION_MS;
            for (File file : cached) {
                if (FILE_NAME.matcher(file.getName()).matches() && file.lastModified() < expired) file.delete();
            }
        }
        String name = "training-" + UUID.randomUUID().toString().replace("-", "") + ".jpg";
        File image = new File(folder, name);
        try (FileOutputStream stream = new FileOutputStream(image)) {
            stream.write(bytes);
        } catch (IOException error) {
            image.delete();
            throw error;
        }

        Uri uri = new Uri.Builder().scheme("content")
                .authority(context.getPackageName() + SUFFIX).appendPath(name).build();
        Intent send = new Intent(Intent.ACTION_SEND).setType(MIME)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(DISPLAY_NAME, uri));
        return send;
    }

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "training-share");
    }

    private File image(Uri uri) throws FileNotFoundException {
        Context context = getContext();
        String name = uri.getLastPathSegment();
        if (context == null || !"content".equals(uri.getScheme())
                || !(context.getPackageName() + SUFFIX).equals(uri.getAuthority())
                || uri.getPathSegments().size() != 1 || name == null
                || !FILE_NAME.matcher(name).matches()) throw new FileNotFoundException();
        File file = new File(folder(context), name);
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(image(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] columns, String selection, String[] args, String sort) {
        try {
            File file = image(uri);
            if (columns == null) columns = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            MatrixCursor cursor = new MatrixCursor(columns, 1);
            MatrixCursor.RowBuilder row = cursor.newRow();
            for (String column : columns) {
                if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add(DISPLAY_NAME);
                else if (OpenableColumns.SIZE.equals(column)) row.add(file.length());
                else row.add(null);
            }
            return cursor;
        } catch (FileNotFoundException error) {
            return null;
        }
    }

    @Override public String getType(Uri uri) {
        try { image(uri); return MIME; } catch (FileNotFoundException error) { return null; }
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}

