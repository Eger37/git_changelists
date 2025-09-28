import * as vscode from 'vscode';

export interface Changelist {
    id: string;
    name: string;
    files: string[];
    created: Date;
    modified: Date;
}

export interface ChangelistFile {
    uri: vscode.Uri;
    relativePath: string;
    changelistId: string;
}

export interface ChangelistData {
    changelists: { [id: string]: Changelist };
    defaultChangelist: string;
}

export interface GitFileStatus {
    uri: vscode.Uri;
    status: string;
    original?: vscode.Uri;
}